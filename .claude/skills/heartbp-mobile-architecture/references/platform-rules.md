# Platform rules that bite

Checked on 2026-11-25 against docs.expo.dev (SDK 58), developer.android.com, developer.apple.com and the
packages' repositories. Every native library sits behind one adapter in the owning feature's `data/`
folder, so a library or OS change touches one file and tests use a fake.

## Build floor

- Expo SDK 58 targets compileSdk 37 and targetSdk 36 (Play requires target API 36 from 2026-08-31),
  iOS 16.4+ and Xcode 26.4+.
- `["expo-build-properties", { "android": { "minSdkVersion": 26 } }]`. React Native's default is 24.
  26 is the floor for Health Connect.
- App ID `com.abdelrahmanmahmoud.heartbp` (`ios.bundleIdentifier`, `android.package`).
- Permissions are declared in `app.config.ts` (`android.permissions`, `ios.infoPlist`) or by a
  library's config plugin, never by editing generated native folders. `android/` and `ios/` are not
  committed (Continuous Native Generation).

## Medication reminders: exact alarms

Facts (docs.expo.dev/versions/latest/sdk/notifications, developer.android.com):
- From Android 12 an exact-time notification needs `SCHEDULE_EXACT_ALARM` in the manifest. Android 14+
  denies it by default to newly installed apps.
- `USE_EXACT_ALARM` is granted without a prompt, but Google Play restricts it to alarm clock, timer and
  calendar apps. A medication reminder app is not in that list. **Never declare `USE_EXACT_ALARM`.**
- expo-notifications `delivery` option (Android, on DAILY, DATE, WEEKLY, MONTHLY and YEARLY triggers):
  `'bestEffort'` (default) uses `setExactAndAllowWhileIdle()`, which some OEM builds defer by minutes.
  `'alarmClock'` uses `setAlarmClock()`, is not deferred for battery saving, shows the system alarm icon,
  and is named in the docs for medication reminders. It needs the exact-alarm permission; without it,
  it falls back to `bestEffort`.
- When the user revokes the exact-alarm permission, Android restarts the app and cancels its exact
  alarms.
- `RECEIVE_BOOT_COMPLETED` is added by the library so schedules survive a reboot.
- iOS keeps only the soonest 64 pending local notifications and discards the rest (Apple,
  UILocalNotification documentation).

Rules:
1. `android.permissions` includes `SCHEDULE_EXACT_ALARM`. `requestExactAlarmPermissionsAsync` rejects if
   it is not declared. Remote notifications stay enabled in the expo-notifications plugin, because push
   goes through Expo's push service.
2. On Android create the reminder channel with `setNotificationChannelAsync` before asking for the
   notification permission: Android 13 shows the prompt only once a channel exists. Channel names come
   from the translation files.
3. Onboarding asks in order, each after a screen that explains in plain words why a missed dose
   reminder matters: notifications (`requestPermissionsAsync`), then "Alarms & reminders"
   (`requestExactAlarmPermissionsAsync`, which opens system settings). A refusal is accepted. No loop, no
   nagging.
4. `ReminderScheduler` (adapter over expo-notifications) checks `getExactAlarmPermissionsAsync` on every
   scheduling run. Granted: `delivery: 'alarmClock'`. Not granted: `bestEffort`, and the medications
   screen shows a persistent, dismissible notice that reminders may arrive late, with a button to the
   settings screen.
5. Reconcile from the SQLite schedule on app start, on return to foreground (the permission may have
   changed) and after a timezone change. Each scheduled notification carries a signature of its trigger
   and delivery mode; exactly the ones whose signature changed are redone. The list of pending
   notifications is never the source of truth.
6. Repeating triggers (decided 2026-11-27). A dose time taken every day is one `DAILY` trigger
   (`hour`, `minute`); a dose time on chosen weekdays is one `WEEKLY` trigger per weekday (1 = Sunday).
   Both match local wall-clock time across DST, checked in the SDK 58 source: Android recomputes the next
   fire from `Calendar.getInstance()` (device zone) after every delivery, and iOS uses
   `UNCalendarNotificationTrigger(dateMatching:repeats: true)` with no fixed time zone. One-off `DATE`
   triggers are used only where repeating would be wrong: an end date inside the 14-day window, or a
   start date still ahead (no reminder before the patient starts). Limit: iOS keeps 64 pending, the app
   uses at most 60 (Android 200). A schedule needs 1 per daily time, 1 per chosen weekday per weekly
   time, and up to 14 per time for a bounded schedule. Over the limit, the soonest are kept and the
   patient sees a notice with the numbers, never a silent drop. A repeating reminder still fires for a
   dose already marked taken; a one-off for a taken or skipped dose is not scheduled. The device time
   zone is part of a repeating reminder's signature, because Android keeps the absolute alarm time
   after a zone change. Tapping a reminder opens Today at that dose (`slot` = medication and local
   time; iOS reports the fire date in seconds, Android in milliseconds; a tap more than an hour before
   the dose time belongs to the previous day, and Today shows that dose too). Known limit: an end date
   beyond the window keeps a repeating trigger, so if the app is not opened in the last 14 days before
   the end date, reminders continue past it.
7. Reminder text never names the medication or dose on the lock screen (heartbp-clinical-safety §7).
8. Escalation (dose not confirmed after N minutes) is sent by the server as a push, so it still works
   when local scheduling is degraded. N is a per-patient setting.
9. Background refresh (decided 2026-11-28), best-effort only. expo-background-task (MIT, 58.x) runs
   `heartbp-reminder-refresh` at most every 12 hours (`minimumInterval: 720`) while signed in; sign-out
   unregisters it. It rebuilds the schedule from the local copy exactly as the foreground does, and
   never calls the server. The refresh on app open and return to foreground stays the main path,
   because the system may run the task late or never. Checked in the 58.0.13 source and docs:
   - Android: WorkManager one-time work re-enqueued after each run, minimum 15 minutes, requires a
     network connection (`NetworkType.CONNECTED`), skipped while the app is in the foreground, varies
     by vendor. Survives a swipe from recents; stops after a force stop until the app is opened.
   - iOS: `BGProcessingTaskRequest` with `requiresNetworkConnectivity = true`; the system picks the
     time, often overnight, and short intervals are ignored. A swipe in the app switcher stops it until
     the app is opened. Not available on the simulator. The config plugin adds the `processing`
     background mode and `BGTaskSchedulerPermittedIdentifiers`.
   - Not in Expo Go (registration is skipped there), which this app never uses anyway.
   - The task is defined in `index.ts`, the app entry, because a background run starts the bundle
     without the React tree. When the app is in memory (Android keeps the process, iOS resumes a
     suspended app), `DataServicesProvider` has attached its scheduler to `liveScheduler` and the task
     rebuilds through it, on the app's connection. Otherwise it opens its own connection
     (`useNewConnection`, since expo-sqlite shares one per file and closing it would close the app's),
     never creates a key or resets the file, and skips the run when the app has not yet applied a newer
     migration.
   - Rebuilds never overlap: each scheduler coalesces requests made during a run into one more run,
     and every scheduler in the process takes turns through one queue. Sign-out clears reminders in
     its own turn (`afterReminderRebuilds`), so a rebuild in progress cannot schedule some again after
     it. `liveScheduler` is the one module-level handle in the app; it exists because the task has no
     access to the React tree. Keys and
     tokens are stored `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`, so it can read them while the phone is
     locked.
   - A registration made earlier keeps its old interval: `registerTaskAsync` returns early when the
     task is already registered.

## Push

- Push goes through Expo's push service (decided). The app registers `getExpoPushTokenAsync({ projectId })`
  after sign-in and sends it to the backend; the backend calls Expo's push API. The project ID comes
  from `eas init`, an account step the user runs.
- Payload `data`, `title` and `body` carry no health data: only IDs, a type and generic localized text
  ("You have a new message from your care team"). The app fetches details after it opens. The
  notification passes through Expo's, Google's and Apple's servers and shows on the lock screen
  (heartbp-clinical-safety §7).
- One permission request covers local and push notifications. Do not ask twice.

## Health data

Packages (checked on GitHub and npm, 2026-11-25):

| Platform | Package | Version | License | Evidence |
|---|---|---|---|---|
| iOS | @kingstinct/react-native-healthkit | 16.2.0 | MIT | Expo config plugin with `NSHealthShareUsageDescription` / `NSHealthUpdateUsageDescription` (README). Blood pressure read and write as a correlation: `saveCorrelationSample` / `queryCorrelationSamples` with `HKCorrelationTypeIdentifierBloodPressure`. Nitro module; peer `react-native-nitro-modules` (MIT). |
| Android | react-native-health-connect | 4.1.3 | MIT | Expo plugin built in since v4 (`expo-health-connect` is deprecated and merged into it). TurboModule. `BloodPressureRecord` and `HeartRateRecord` read and write. |

Rejected: react-native-health (no New Architecture support, no blood pressure write, last commit
2024-10) and react-native-health-link (depends on both of those older packages, blood pressure
read-only).

Android (Health Connect):
- The SDK works from API 26, but the Health Connect app needs API 28. The adapter calls `getSdkStatus()`
  first and treats "unavailable" as a normal state. On Android 13 and below, when the status says the
  Health Connect app must be installed or updated, offer to open its Play Store page
  (`com.google.android.apps.healthdata`) with `Linking`. From Android 14 it is part of the system.
- The plugin adds the permissions-rationale intent filter and the Android 14+ permission-usage activity
  alias. The rationale screen is a real app screen showing the same privacy policy as the Play Console
  declaration.
- The plugin does not add the data permissions. List them in `android.permissions`:
  `android.permission.health.READ_BLOOD_PRESSURE`, `WRITE_BLOOD_PRESSURE`, `READ_HEART_RATE`,
  `WRITE_HEART_RATE`. Request nothing else.
- Health Connect access is declared in the Play Console. Review takes about one to two weeks, so plan it
  before release.
- The library writes `BloodPressureRecord` with a null zone offset. Store `measured_at` in UTC and keep
  the device's offset in our own row.

iOS (HealthKit):
- iOS never reveals whether read access was granted. Denied reads look like "no data". The UI says "No
  readings found in Apple Health" and links to the Health app. It never says "permission denied".
- Usage descriptions are localized in Arabic and English.

The `HealthStore` adapter turns platform records into the app's `NewReading` with `source:
'healthKit' | 'healthConnect'` and passes them through the same entry validation as manual readings.

## Bluetooth cuffs

Choice: **react-native-ble-manager** 13.0.2 (Apache-2.0), behind the `BloodPressureCuff` adapter in
`features/readings/data/`.

| | react-native-ble-manager 13.0.2 | react-native-ble-plx 3.5.1 |
|---|---|---|
| License | Apache-2.0 (LICENSE, package.json, npm agree) | LICENSE file and GitHub say Apache-2.0, but package.json and npm say MIT |
| Last release / commit | 2026-11-23 / 2026-11-23, 3 open issues | 2026-02-18 / 2026-03-09, 44 open issues |
| New Architecture | TurboModule (`BleManager.java` extends `NativeBleManagerSpec`); README: RN 0.76+ supports only the New Architecture | Legacy bridge module (`BlePlxModule` extends `ReactContextBaseJavaModule`); open iOS release crash on the New Architecture (#1278); TurboModule rewrite (#1331) unmerged |
| Expo plugin | built in (`neverForLocation`, `isBleRequired`, `bluetoothAlwaysPermission`) | built in |
| Indications on Android | `Peripheral.java:724-731` writes `ENABLE_INDICATION_VALUE` when the characteristic only indicates | `BleModule.java:1460-1467` calls `setupIndication` for indicatable characteristics |

Expo SDK 55+ runs only on the New Architecture, so ble-plx would depend on the interop layer for a
safety-relevant input. react-native-ble-nitro (MIT, 1.16.x) also handles indications and is a credible
fallback, but it is younger. The adapter keeps the choice swappable.

Apache-2.0 obligations: ship the license text and any NOTICE file in the app's licenses screen.

Permissions:
- Plugin option `neverForLocation: true` declares `BLUETOOTH_SCAN` with `neverForLocation`, plus
  `BLUETOOTH_CONNECT`, and location only up to API 30 (see the plugin-order note under Emergency). It
  also adds the legacy `BLUETOOTH` and `BLUETOOTH_ADMIN` permissions without `maxSdkVersion`; they are
  harmless on API 31+, where the system ignores them.
- The library does not request runtime permissions. The adapter requests `BLUETOOTH_SCAN` and
  `BLUETOOTH_CONNECT` with `PermissionsAndroid` after the explanation screen.
- iOS: `NSBluetoothAlwaysUsageDescription`, localized.

Bluetooth SIG Blood Pressure Service:
- Service `0x1810`. Measurement characteristic `0x2A35` uses **indicate**. Call `startNotification` on
  it. On Android the library enables indications for an indicate-only characteristic. On iOS
  `setNotifyValue` enables whichever the characteristic supports.
- Layout: flags (1 byte); systolic, diastolic, mean arterial pressure (SFLOAT each); timestamp (7 bytes,
  if flag bit 1); pulse rate (SFLOAT, if bit 2); user ID (uint8, if bit 3); measurement status (16 bits,
  if bit 4).
- Flag bit 0 is the unit: 0 = mmHg, 1 = kPa. Convert kPa to mmHg in the parser (heartbp-clinical-safety
  §6). Store and display mmHg only.
- SFLOAT is 16 bits: 4-bit signed exponent, 12-bit signed mantissa. `0x07FF` (NaN), `0x0800` (NRes),
  `0x07FE` (+INF) and `0x0802` (−INF) reject the measurement.
- Measurement status bits (body movement, cuff too loose, irregular pulse, improper position) are stored
  with the reading and shown as plain-language notes. They are not diagnoses.
- Cuffs often send stored past measurements on connect. De-duplicate by device timestamp.
- The parser is a pure function in `domain/` with unit tests over byte fixtures: kPa, missing optional
  fields and every special value.

## Emergency location and calling

- Calling: `Linking.openURL('tel:<number>')` from React Native opens the dialer with the number filled
  in. No package is needed. The app never places calls silently. Text messages use expo-sms, because an
  `sms:` link takes several recipients and a body only in formats that differ by platform and are not
  documented by Apple. Call `openURL` directly and handle its rejection. Do not gate on
  `canOpenURL`: on Android 11+ it returns false unless the manifest has a `<queries>` entry, which would
  need a config plugin (unverified for SDK 58).
- Location uses expo-location with expo-task-manager for the location foreground service (both MIT,
  approved, installed in the emergency slice).
- Emergency number country (heartbp-clinical-safety §9): the device region from expo-localization
  `getLocales()[0].regionCode`, confirmed by the user during onboarding. expo-cellular is rejected (its
  SIM country is `null` on iOS, and onboarding confirmation covers the difference).
- iOS: dialing with `tel:` puts the app in the background, so location continues during the call only
  with `UIBackgroundModes` `location`. Enable background location updates only while an emergency is
  active and stop them when it ends.
- Plugin order: list the expo-location plugin before react-native-ble-manager. The Bluetooth plugin adds
  `ACCESS_FINE_LOCATION` and `ACCESS_COARSE_LOCATION` with `maxSdkVersion=30` when they are not already
  declared, which would remove emergency location on Android 12+. Check the merged manifest of the
  first development build (unverified).
- The emergency is started by the user in the foreground. A location foreground service started from
  that action counts as foreground access. **Do not request `ACCESS_BACKGROUND_LOCATION`.** On Android
  14 the service needs `FOREGROUND_SERVICE_LOCATION` and type `location`, declared in the Play Console.
- If no fix arrives within `emergencyLocationTimeout` (heartbp-clinical-safety §9), use the last known
  position with its age. The call button never waits for location.
- Current state (2026-11-29): one foreground fix per emergency screen, for the text message. No
  foreground service, no `UIBackgroundModes` `location` and no `ACCESS_BACKGROUND_LOCATION` yet, so
  location does not continue during the call; live location comes with the server fan-out. The plugin
  sets only the when-in-use string (Arabic and English through the app config `locales`, read from
  `ar.json` and `en.json` under `permissions`) and removes the always, full-accuracy and motion keys.
- Contacts: expo-contacts asks for contacts permission only when the patient taps "Choose from my
  contacts". Its plugin declares `WRITE_CONTACTS`, which the app blocks with
  `android.blockedPermissions`; it only reads the picked contact.

Sources: docs.expo.dev (notifications, localization, build-properties, sqlite, development builds,
new-architecture), developer.android.com (schedule-exact-alarms, bt-permissions, health-connect
get-started, fgs-types-required), Play policy on exact alarms, developer.apple.com (setNotifyValue,
UILocalNotification), GitHub sources of react-native-ble-manager, react-native-ble-plx (with
RxAndroidBle), react-native-ble-nitro, @kingstinct/react-native-healthkit, react-native-health,
react-native-health-connect, and registry.npmjs.org for versions and licenses. Bluetooth SIG assigned
numbers and BLS 1.1.1.
