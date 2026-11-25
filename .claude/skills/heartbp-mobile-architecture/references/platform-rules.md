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
   it is not declared. The expo-notifications plugin sets `enableRemoteNotifications` according to the
   push decision (an open decision in heartbp-conventions).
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
5. Reschedule everything from the SQLite schedule on app start, on return to foreground (the
   permission may have changed) and after a timezone change. The list of pending notifications is never
   the source of truth.
6. iOS: schedule only the next 64 occurrences across all medications, nearest first, and top up on
   every start and return to foreground.
7. Reminder text never names the medication or dose on the lock screen (heartbp-clinical-safety §7).
8. Escalation (dose not confirmed after N minutes) is sent by the server as a push, so it still works
   when local scheduling is degraded. N is a per-patient setting.

## Push

- expo-notifications handles push permission and tokens. Whether the backend sends through Expo's push
  service (`getExpoPushTokenAsync`) or directly through FCM and APNs (`getDevicePushTokenAsync`) is an
  open decision: Expo's service is one more processor of notification metadata.
- Payloads carry IDs and a type only. The app fetches details after it opens. A push never contains a
  reading value, symptom or medication name: it shows on the lock screen and passes through Google's and
  Apple's servers, and through Expo's if that option is chosen.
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
  in. No package is needed. The app never places calls silently. SMS fallback:
  `Linking.openURL('sms:…')`. Call `openURL` directly and handle its rejection. Do not gate on
  `canOpenURL`: on Android 11+ it returns false unless the manifest has a `<queries>` entry, which would
  need a config plugin (unverified for SDK 58).
- Location uses expo-location (MIT), pending the user's approval as a dependency. Its location
  foreground service needs `expo-task-manager` (MIT, a peer of expo-location), pending with it.
- Emergency number country (heartbp-clinical-safety §9): on Android the SIM country from expo-cellular
  `getIsoCountryCodeAsync()` (MIT, pending approval; it returns `null` on iOS), then the device region
  from expo-localization `getLocales()[0].regionCode`. On iOS the device region only.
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

Sources: docs.expo.dev (notifications, localization, build-properties, sqlite, development builds,
new-architecture), developer.android.com (schedule-exact-alarms, bt-permissions, health-connect
get-started, fgs-types-required), Play policy on exact alarms, developer.apple.com (setNotifyValue,
UILocalNotification), GitHub sources of react-native-ble-manager, react-native-ble-plx (with
RxAndroidBle), react-native-ble-nitro, @kingstinct/react-native-healthkit, react-native-health,
react-native-health-connect, and registry.npmjs.org for versions and licenses. Bluetooth SIG assigned
numbers and BLS 1.1.1.
