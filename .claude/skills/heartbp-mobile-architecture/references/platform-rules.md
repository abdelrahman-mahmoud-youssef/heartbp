# Platform rules that bite

Checked on 2026-11-25 against docs.expo.dev (SDK 58), developer.android.com, developer.apple.com and the
packages' repositories. Every native library sits behind one adapter in the owning feature's `data/`
folder, so a library or OS change touches one file and tests use a fake.

## Build floor

- Expo SDK 58 targets compileSdk 37 and targetSdk 36 (Play requires target API 36 from 2026-08-31),
  iOS 16.4+ and Xcode 26.4+.
- No `minSdkVersion` override: React Native's default of 24 applies, and no dependency needs more
  (checked 2026-12-03, including MapLibre, which takes the app's value).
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
   `heartbp-reminder-refresh` at most every 12 hours (`minimumInterval: 720`) whenever the database key
   exists; "Delete my data" unregisters it. It rebuilds the schedule from the local copy exactly as the foreground does, and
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
     and every scheduler in the process takes turns through one queue. "Delete my data" clears reminders
     in its own turn (`afterReminderRebuilds`), so a rebuild in progress cannot schedule some again after
     it. `liveScheduler` is the one module-level handle in the app; it exists because the task has no
     access to the React tree. The
     database key and the device account are stored `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`, so it can read them while the phone is
     locked.
   - A registration made earlier keeps its old interval: `registerTaskAsync` returns early when the
     task is already registered.

## Push

- Push goes through Expo's push service (decided). The app registers `getExpoPushTokenAsync({ projectId })`
  once the device account is registered and sends it to the backend; the backend calls Expo's push API. The project ID comes
  from `eas init`, an account step the user runs.
- Payload `data`, `title` and `body` carry no health data: only IDs, a type and generic localized text
  ("Open HeartBP to see the details"). The app fetches details after it opens. The
  notification passes through Expo's, Google's and Apple's servers and shows on the lock screen
  (heartbp-clinical-safety §7).
- One permission request covers local and push notifications. Do not ask twice.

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
new-architecture), developer.android.com (schedule-exact-alarms, fgs-types-required), Play policy on
exact alarms, developer.apple.com (UILocalNotification), and registry.npmjs.org for versions and
licenses.
