---
name: heartbp-clinical-safety
description: Clinical safety rules for HeartBP in both codebases — per-patient doctor targets, the evaluation findings and their wording, sourced default categories, red-flag symptoms routing to emergency, entry validation and units, health data kept out of logs, analytics, notifications and crash reports, the audit trail, and the offline emergency flow. Use whenever code or copy touches readings, targets, alerts, symptoms, medication timing, the emergency flow, logging, analytics or notification content. Owns all clinical wording and the "emergency is never blocked" rule. Not for general architecture (heartbp-mobile-architecture, heartbp-go-backend) or visual styling (heartbp-ui-design).
---

# HeartBP clinical safety

These rules exist because a wrong number, a reassuring sentence or a leaked reading can hurt a
patient. If a task conflicts with a rule here, stop and ask the user. Do not find a workaround.
Sources, citations and the pending default values are in [references/sources.md](references/sources.md).

## 1. Targets come from the doctor

- A patient's target ranges (systolic and diastolic upper limits, optional lower limits, optional pulse
  range) are the ones their doctor gave them (decided 2026-11-28). The patient types in what their
  doctor told them on the targets screen, stored in `bp_targets` with `set_by = 'patient'` and
  `effective_from`. A row with `set_by = 'doctor'` never comes from the patient: the API refuses a
  patient push that claims it, or that changes or deletes such a row (`doctor_set`), and on the device
  such a row wins over the patient's own row and is shown read-only.
- A value equal to a limit is within target.
- No clinical threshold appears as a literal in code, in either codebase. Evaluation code receives
  targets and the default set as data.

Bad:

```ts
if (reading.systolicMmhg >= 140) return 'high';
```

Good:

```ts
const findings = evaluateReading(reading, targets, defaults);
```

## 2. The finding set

Evaluation returns only these findings. The UI maps each one to a label, an icon and a color.
No other status exists.

| Finding | Comes from |
|---|---|
| `withinTarget` | doctor's targets |
| `aboveTarget` | doctor's targets (per measure) |
| `belowTarget` | doctor's targets (per measure) |
| `severeRange` | the default set's severe-range values, applies whether or not targets exist |
| `guidelineCategory(name)` | the default set, only while the doctor has not set targets |

## 3. Defaults before a doctor sets targets

- The default set lives in one data file per codebase (`mobile/assets/clinical/default_categories.json`,
  seeded into the backend by a migration). Every entry carries `source`, `citation` (with DOI) and
  `clinical_review_status: "pending"`.
- The proposed default is the AHA/ACC adult categories (2025 guideline, same cutoffs as 2017). ESC 2024
  uses different cutoffs. Which set applies is a clinical decision. It stays `pending` until a
  clinician signs off.
- Never write a number that is not in the reference file. If a needed number has no source, stop and
  ask.

## 4. Red flags always route to the emergency flow

- The red-flag list is data (`red_flags` in the same clinical data file), each entry with its source and
  review status. The product brief requires chest pain, shortness of breath, fainting, and sudden
  sweating with dizziness. The AHA crisis symptoms (back pain, numbness, weakness, change in vision,
  difficulty speaking) and the stroke signs in the reference file are proposed additions pending
  clinical review. Until that review happens, ask before shipping without them.
- Symptom entry is offered with every reading and from home. Selecting a red flag goes straight to
  `/emergency`. No confirmation dialog, no "are you sure", no waiting for sync.
- A `severeRange` finding prompts a recheck after one minute and a symptom check, with the emergency
  button visible throughout. This applies after a doctor has set targets too.
- The app never tells the user they are not having an emergency. There is no "you're fine" path and no
  algorithm that downgrades a red flag.
- **Emergency button in the top bar (decided 2026-12-11 by the product owner, replacing the 2026-12-10
  assistant-in-its-place decision):** every screen carries the red emergency button in its top bar, so the
  emergency screen is one tap away again. The assistant is its own tab. The chat still pins the call-123
  button above the messages, a typed red flag in the chat gets the emergency answer without the model,
  and `/emergency` stays outside every guard.
  the chat gets the emergency answer without the model, and `/emergency` stays outside every guard.
- **The emergency route is never blocked**: not by onboarding, sync, a permission prompt,
  an update dialog or a loading state. heartbp-mobile-architecture and heartbp-ui-design implement
  this rule. This skill owns it.

## 5. The app never diagnoses

Wording describes the reading against the target and tells the person who to contact.

| Bad | Good |
|---|---|
| "You have stage 2 hypertension." | "This reading is above your target. Contact your doctor." (with a doctor-set row: "the target your doctor set") |
| "Your heart is fine." | "This reading is within your target." |
| "This is not an emergency." | (never shown) |
| "Possible heart attack detected." | "Your symptoms need urgent help. Call an ambulance now." |
| "Stage 1 hypertension" next to the reading | "The American Heart Association places this reading in the range it calls Stage 1. Your doctor has not set your targets yet." |

- A `guidelineCategory` is always shown through that last template: it names the organisation and says
  targets are not set. It is never a bare label.
- Clinical copy in both translation files is reviewed by a clinician before release. Clinical keys live
  under the `clinical.` prefix in `ar.json` and `en.json`. Every new clinical key is also added to
  `src/core/i18n/clinical-review.json` with `"status": "pending"`, and changes to `"approved"` only
  after sign-off. A unit test fails if a `clinical.` key is missing from that file.

## 6. Entry validation and units

- Readings are entered by hand only. They are validated once, where they enter: the entry form and
  the API decoder. Later code trusts them.
- Units are always explicit: field names end in `Mmhg` or `Bpm` (`systolic_mmhg`, `pulse_bpm`), and the
  UI always prints the unit.
- Stored values are integers. Any fractional mmHg or bpm value (such as an average) is rounded half
  away from zero. Both codebases use that one rule.
- Two plausibility tiers, both from the reference file and both `pending` review:
  - **Reject** values that cannot come from a working upper-arm cuff: systolic not greater than
    diastolic, or pressure above the cuff's maximum. The API enforces this tier too.
  - **Confirm** values outside a validated device's measurement range: the user sees "Please check
    this value" and can save it. A real but extreme reading, such as a very slow pulse, must never be
    blocked.
- `measured_at` is the measurement time, not the save time.

## 7. Health data never leaves through side channels

Health data means readings, pulse, symptoms, medications and doses, targets, notes, diagnoses and
location.

- Logs carry IDs only (patient ID, reading ID, request ID, job ID). This applies to Go slog, React Native
  `console.*`, and error messages that end up in logs. JSON decode failures name the endpoint, never the
  payload (`new ApiFormatError('/v1/readings')`, never the raw JSON).
- No analytics SDK. Crash reporting, if added later, must strip payloads and breadcrumbs of health
  data and needs the user's approval first.
- Push and local notification text shows no values, symptoms or drug names on the lock screen:
  "It's time for your 8:00 medication", not "Take Amlodipine 5 mg".
- SMS to emergency contacts contains only what the patient chose to share: their name, that they
  need help, and the location link.

## 8. Audit trail

Every alert raised, alert delivered, emergency started, contact notified, call launched, emergency
ended and target change is an append-only `audit_events` row: `id`, `patient_id`, `kind`, `ref_id`,
`actor`, `occurred_at`. It is written in the same transaction as the event (server) or the same SQLite
transaction (device, then synced). Audit rows are never updated or deleted by application code; a
repeated push of a stored row returns it unchanged. They hold the kind and `ref_id` only, never values.
The one deletion is account deletion, which removes everything of the patient (the in-app deletion the
stores require). In this slice the device writes `alert_raised` (a reading in the severe range, same
transaction as the reading), `emergency_started` (a red flag selected), `call_launched` (before the
dialer opens) and `target_changed` (same transaction as setting or clearing targets).
`contact_notified` is written only when the platform confirms the message was sent: iOS reports
it, Android never does, so on Android opening the composer leaves no audit row. Opening a composer
is not a notified contact.

## 9. The emergency flow works offline

- Calling the ambulance opens the dialer with the number filled in (`tel:`). This needs no network.
- Alerting contacts (decided 2026-11-29): the device's SMS composer opens prefilled with every
  contact, the help sentence and the location link; the patient presses send. It works offline. A
  server fan-out, with its `emergencyAlertTimeout`, is a later decision (heartbp-conventions).
- Location: only when permission was already given. Permission is asked on the emergency contacts
  screen after its explanation, never on the emergency screen, where a system dialog would cover the
  call button. The screen takes the last known position at once, then asks for a fresh fix. If none
  arrives within `emergencyLocationTimeout` (10 s), the last known position is used with its date and
  time. The call and the message never wait for location.
- Timeouts are named constants in one emergency config file
  (`features/emergency/domain/emergency-config.ts`). Their values are product decisions: ask the user
  and do not pick one silently.
- The emergency number comes from a per-country table with a source for each entry. Before the user
  confirms it in onboarding, the app uses the device region and shows the number on the emergency
  screen. If the country has no entry, Egypt's number (123) is suggested (decided 2026-12-03:
  HeartBP serves Egypt, and browsers often report another region). The number is never a literal
  in component code.
- Finding the nearest hospital (decided 2026-12-03: an OpenStreetMap extract for Cairo and Giza
  bundled in the app) sits below the call and alert actions and never delays them. It works offline.
  A hospital is called an emergency department only when OpenStreetMap tags it `emergency=yes`; a
  missing tag claims nothing. Every hospital screen says that in an emergency the patient calls 123
  (`clinical.hospitals.callNotice`). OpenStreetMap is named only in the credit line under the map
  (decided 2026-12-04 by the product owner; the ODbL also asks for the data to be offered, which the
  app no longer does). The list is by name unless the patient presses "sort by
  distance", which is the only place location permission is asked.

## 10. Evaluation is the same on both sides

The device evaluates a reading for immediate feedback. Any server-side evaluation implements the same
rules, and both are tested against one case table:
`backend/internal/alerts/testdata/evaluation_cases.json`. The mobile domain test (Jest) reads the same file
by relative path. A rule change updates the table first.

- The Go side is `internal/alerts` (one Strategy type per rule), written 2026-11-28 and run only by its
  tests; nothing on the server calls it. Its tests load the default set from
  `mobile/assets/clinical/default_categories.json`; seeding the set into Postgres comes with the first
  server-side evaluation.
- Both sides return the findings sorted by their string form (`aboveTarget:systolic`,
  `guidelineCategory:stage1`, `severeRange`, `withinTarget`), the form the case table uses.
- The crisis level is "higher than 180/120" (systolic above 180 or diastolic above 120), as the AHA
  pages say; 180/120 itself is not severe.
- Pending-review constants without a published source (the trend notice and parts of the
  plausibility tiers) live in the same data file; Go mirrors the reject tier in `internal/readings` and
  a test fails if the two differ.
