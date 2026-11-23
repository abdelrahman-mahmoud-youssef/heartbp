# Platform rules that bite

Checked against official docs on 2026-11-21. Every package here is reached through one adapter class
in `core/` or the owning feature's `data/` folder, so a platform change touches one file.

## Build floor

- Play requires new apps and updates to target API 36 (Android 16) from 2026-08-31.
- `minSdk 26`. The health package needs it for Health Connect.
- flutter_local_notifications 23.x and health 14.x need compileSdk 37 and AGP 9.1.x.
  flutter_local_notifications 23.x needs Flutter 3.44 or later.
- Core library desugaring on (`isCoreLibraryDesugaringEnabled = true`, `desugar_jdk_libs` 2.1.4) for
  flutter_local_notifications.

## Medication reminders: exact alarms

Facts:
- Android 14+ no longer pre-grants `SCHEDULE_EXACT_ALARM` to new installs targeting Android 13+. It is
  denied by default.
- `USE_EXACT_ALARM` is a restricted Play permission. Its acceptable uses are alarm/timer apps and
  calendar apps. A medication reminder app is not on that list. **Do not declare `USE_EXACT_ALARM`.**
- When the user revokes `SCHEDULE_EXACT_ALARM`, the app is stopped and all future exact alarms are
  cancelled.
- iOS keeps at most 64 pending local notifications per app (flutter_local_notifications README).
  Anything beyond that is silently not delivered.

Rules:
1. Declare `SCHEDULE_EXACT_ALARM`, `POST_NOTIFICATIONS` and `RECEIVE_BOOT_COMPLETED`, plus the
   `ScheduledNotificationReceiver` and `ScheduledNotificationBootReceiver` receivers from the
   flutter_local_notifications README.
2. Onboarding asks in order: notifications (`requestNotificationsPermission()`), then "Alarms &
   reminders" (`requestExactAlarmsPermission()`, which opens the system screen). Before each request, a
   screen explains in plain words why a missed dose reminder matters. A refusal is accepted. The flow
   does not loop or nag.
3. `ReminderScheduler` (adapter over flutter_local_notifications) picks the mode on every schedule
   call:
   - `canScheduleExactNotifications() == true` → `AndroidScheduleMode.exactAllowWhileIdle`
   - otherwise → `AndroidScheduleMode.inexactAllowWhileIdle`, and the medication screen shows a
     persistent, dismissible notice that reminders may arrive a few minutes late, with a button to
     the settings screen.
4. Reschedule everything from the Drift medication schedule on app start, on resume (the permission
   may have changed) and after a timezone change. Never treat the plugin's pending list as the source
   of truth.
5. iOS: schedule only the next 64 occurrences across all medications, nearest first, and top up on
   every app start and resume.
6. Times are `TZDateTime` from the `timezone` package, with the device zone from `flutter_timezone`.
7. Reminder escalation (dose not confirmed after N minutes) is server-side through FCM, so it still
   works when local scheduling is degraded. The minutes value is a per-patient setting, not a
   constant in code.

## Push (firebase_messaging 17.x)

- The background handler is a top-level function annotated `@pragma('vm:entry-point')`, registered with
  `FirebaseMessaging.onBackgroundMessage`.
- `requestPermission()` is required on iOS and Android 13+. The notification permission ask in onboarding
  covers both plugins. Do not ask twice.
- Payloads carry IDs and a type. The app fetches details after opening. A push never contains a reading
  value, symptom or medication name, because it is shown on the lock screen and passes through Google
  and Apple servers.

## Health data (health 14.x)

Android:
- Health Connect is part of the framework from Android 14. On Android 13 and below, check
  `getHealthConnectSdkStatus()` and offer `installHealthConnect()`.
- `MainActivity` extends `FlutterFragmentActivity`. With `FlutterActivity`, `requestAuthorization`
  returns false.
- Manifest: `<queries><package android:name="com.google.android.apps.healthdata"/></queries>`, the
  `androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE` intent filter, and the `ViewPermissionUsageActivity`
  activity-alias with `android.permission.START_VIEW_PERMISSION_USAGE`. The rationale screen is a real app
  screen that explains what is read and why.
- Request only `READ_BLOOD_PRESSURE`, `WRITE_BLOOD_PRESSURE`, `READ_HEART_RATE`, `WRITE_HEART_RATE`.

iOS:
- HealthKit capability, `NSHealthShareUsageDescription` and `NSHealthUpdateUsageDescription` in Arabic
  and English (`InfoPlist.strings`).
- iOS never reveals whether read access was granted. Denied reads look like "no data". The UI says
  "No readings found in Apple Health" and links to the Health app settings. It never says
  "permission denied".

API: `Health().configure()` once, then `requestAuthorization(types, permissions: …)`,
`getHealthDataFromTypes(types: …, startTime: …, endTime: …)`, `writeBloodPressure(systolic: …,
diastolic: …, startTime: …)`. Types: `HealthDataType.BLOOD_PRESSURE_SYSTOLIC`,
`BLOOD_PRESSURE_DIASTOLIC`, `HEART_RATE`.

The `HealthSource` adapter turns platform records into the app's `NewReading` with `source:
healthKit | healthConnect` and passes them through the same entry validation as manual readings.

## Bluetooth cuffs

Plugin: universal_ble 3.x (BSD-3-Clause, publisher navideck.com). Only `BloodPressureCuff` (adapter) in
`features/readings/data/` imports it, so the plugin stays swappable. Its transitive dependencies are
bluez (MPL-2.0, Linux only) and flutter_web_bluetooth (MIT). Both show up in Flutter's license page.

API used by the adapter:
- `UniversalBle.requestPermissions(withAndroidFineLocation: false)`, called by the adapter after the
  explanation screen and before the first scan. `startScan()` would otherwise request permissions
  itself, without the explanation.
- `UniversalBle.startScan(scanFilter: ScanFilter(withServices: [...]))` with the Blood Pressure Service
  UUID, and `UniversalBle.scanStream` for results.
- After connecting: `bleDevice.getCharacteristic(service, characteristic)`, then
  `characteristic.indications.subscribe()` and `characteristic.onValueReceived` for the raw bytes.
  `indications.subscribe()` throws if the characteristic does not support indications.

Permissions (from the universal_ble README):
- Android 12+: `BLUETOOTH_SCAN` with `android:usesPermissionFlags="neverForLocation"`, and `BLUETOOTH_CONNECT`.
- Android 11 and below: `ACCESS_FINE_LOCATION` with `android:maxSdkVersion="30"` and
  `ACCESS_COARSE_LOCATION` with `android:maxSdkVersion="28"`. The plugin's manifest merges in `BLUETOOTH`
  and `BLUETOOTH_ADMIN` with `android:maxSdkVersion="30"`.
- iOS: `NSBluetoothAlwaysUsageDescription`.

Bluetooth SIG Blood Pressure Service:
- Service `0x1810`. Measurement characteristic `0x2A35` uses **indicate**, so subscribe to indications.
- Layout: flags (1 byte); systolic, diastolic, mean arterial pressure (SFLOAT each); timestamp (7 bytes,
  if flag bit 1); pulse rate (SFLOAT, if bit 2); user ID (uint8, if bit 3); measurement status (16 bits,
  if bit 4).
- Flag bit 0 is the unit: 0 = mmHg, 1 = kPa. Convert kPa to mmHg in the parser. Store and display mmHg
  only.
- SFLOAT is 16 bits: 4-bit signed exponent, 12-bit signed mantissa. Special values `0x07FF` (NaN),
  `0x0800` (NRes), `0x07FE` (+INF) and `0x0802` (−INF) reject the measurement.
- Measurement status bits (body movement, cuff too loose, irregular pulse, improper position) are
  stored with the reading and shown as plain-language notes. They are not diagnoses.
- Cuffs often send stored past measurements on connect. De-duplicate by device timestamp.
- The parser is a pure function with unit tests over byte fixtures, including kPa, missing optional
  fields and every special value.

Heart Rate Service `0x180D` / `0x2A37` (notify) only if a supported device needs it.

## Emergency location and calling

Packages, pending the user's approval since neither is in the decided stack yet:
- url_launcher 6.3.x for `tel:` and `sms:`.
- geolocator 14.x for location.

Calling and SMS:
- Android 11+ needs `<queries>` entries for the `tel` and `sms` VIEW intents. iOS needs
  `LSApplicationQueriesSchemes` for `tel` and `sms`.
- The dialer opens with the number filled in (`tel:`). The app never places calls silently.

Location, only during an active emergency:
- The emergency is started by the user in the foreground. A location foreground service started from that
  action counts as foreground access. **Do not request `ACCESS_BACKGROUND_LOCATION`.**
- Android 14: declare `FOREGROUND_SERVICE_LOCATION` and `android:foregroundServiceType="location"`, and
  hold coarse or fine location before `startForeground()`. Declare the type in Play Console.
- iOS: `UIBackgroundModes` includes `location`. Background updates are enabled only while an emergency
  is active and disabled when it ends. geolocator's `AppleSettings.allowBackgroundLocationUpdates`
  defaults to true, so set it explicitly for normal reads.
- If no fix arrives within `emergencyLocationTimeout` (heartbp-clinical-safety §9), use the last known
  position with its age shown. The emergency flow never waits for GPS before offering the call.

Sources: developer.android.com (about/versions/14/changes/schedule-exact-alarms,
develop/background-work/services/alarms/schedule, health-connect get-started, location permissions,
14/changes/fgs-types-required, google/play/requirements/target-sdk), Play policy answer 9888170 and
9799150, developer.apple.com (HealthKit authorizationStatus, CLLocationManager
allowsBackgroundLocationUpdates), pub.dev pages for flutter_local_notifications, firebase_messaging,
health, universal_ble (README, LICENSE and the 3.4.0 source of the Android and Darwin plugins), geolocator,
url_launcher, Bluetooth SIG assigned numbers and the BLS 1.1.1 / HRS 1.0 specifications.
