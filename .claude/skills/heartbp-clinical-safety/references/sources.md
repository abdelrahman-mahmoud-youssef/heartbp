# Clinical sources

Collected on 2026-11-21. **Every value here has `clinical_review_status: pending`.** None of it may
be presented as reviewed until a clinician signs off. Where a primary guideline page could not be
fetched, the note says so.

## Adult blood pressure categories: AHA/ACC (proposed default)

Jones DW, Ferdinand KC, Taler SJ, Johnson HM, Shimbo D, et al. 2025 AHA/ACC/AANP/AAPA/ABC/ACCP/ACPM/AGS/
AMA/ASPC/NMA/PCNA/SGIM Guideline for the Prevention, Detection, Evaluation and Management of High Blood
Pressure in Adults. *Hypertension* 2025;82:e212–e316. doi:10.1161/HYP.0000000000000249. It replaces the
2017 guideline (Whelton PK et al., *Hypertension* 2018;71:e13–e115, doi:10.1161/HYP.0000000000000065).

Cutoffs as published on heart.org ("Understanding Blood Pressure Readings", reviewed 2025-08-14). The
guideline full text returned HTTP 403, so the cutoffs were taken from AHA's patient pages.

| Category | Systolic (mmHg) | | Diastolic (mmHg) |
|---|---|---|---|
| Normal | < 120 | and | < 80 |
| Elevated | 120–129 | and | < 80 |
| Stage 1 hypertension | 130–139 | or | 80–89 |
| Stage 2 hypertension | ≥ 140 | or | ≥ 90 |
| Severe hypertension (no symptoms) | > 180 | and/or | > 120 |
| Hypertensive emergency (with symptoms) | > 180 | and/or | > 120 |

Rechecked 2026-11-28 (heart.org, all three pages "Last Reviewed: Aug 14, 2025"):

- Understanding Blood Pressure Readings,
  https://www.heart.org/en/health-topics/high-blood-pressure/understanding-blood-pressure-readings.
  The table columns are joined by "and/or"; the rows read: Normal "LESS THAN 120" and "LESS THAN 80";
  Elevated "120 – 129" and "LESS THAN 80"; Stage 1 "130 – 139" or "80 – 89"; Stage 2 "140 OR HIGHER" or
  "90 OR HIGHER"; Severe hypertension and Hypertensive emergency both "HIGHER THAN 180" and/or "HIGHER
  THAN 120". The page no longer states that "the higher category applies". Evaluating the rows from the
  highest down, each matching on systolic or diastolic, gives the same result, and that is how the app
  evaluates them. "Only a doctor or other medical professional can confirm a high blood pressure
  diagnosis."
- When To Call 911 About High Blood Pressure,
  https://www.heart.org/en/health-topics/high-blood-pressure/understanding-blood-pressure-readings/hypertensive-crisis-when-you-should-call-911-for-high-blood-pressure.
  Crisis: "higher than 180/120 mm Hg". "Wait at least 1 minute" then "Take your blood pressure again."
  If it is just as high, check for: chest pain; shortness of breath; back pain; numbness; weakness;
  change in vision; difficulty speaking. With any of them: "This is a medical emergency. Do not wait to
  see whether your blood pressure comes down on its own. Call 911." Without them: contact your health
  care professional "as soon as possible". The page's sentence "you likely have severe hypertension" is
  a diagnosis and is never shown in the app (SKILL.md §5).
- Monitoring Your Blood Pressure at Home,
  https://www.heart.org/en/health-topics/high-blood-pressure/understanding-blood-pressure-readings/monitoring-your-blood-pressure-at-home.
  Before measuring: no smoking, caffeinated drinks or exercise within 30 minutes; empty the bladder.
  Cuff on bare skin, not over clothing; either arm. "Allow at least five minutes of quiet rest before
  measurements. Don't talk or use the phone." Arm supported on a flat surface at heart level; the bottom
  of the cuff directly above the bend of the elbow. Same time every day. "Each time you measure, take
  two readings one minute apart." The page does not mention back support or feet flat, so the app does
  not say them.

The app's crisis level is therefore systolic above 180 or diastolic above 120 (180/120 itself is not
crisis), with a recheck after at least 60 seconds.

## Alternative: ESC 2024

McEvoy JW, McCarthy CP, Bruno RM, et al. 2024 ESC Guidelines for the management of elevated blood
pressure and hypertension. *Eur Heart J* 2024;45(38):3912–4018. doi:10.1093/eurheartj/ehae178. Table 5.

| Category | Office | Home |
|---|---|---|
| Non-elevated | < 120/70 | < 120/70 |
| Elevated | 120/70 to < 140/90 | 120/70 to < 135/85 |
| Hypertension | ≥ 140/90 | ≥ 135/85 |

ESC recommends assessing for hypertensive emergency at ≥ 180/110 (sections 5.3.2 and 7.2). This
differs from AHA's > 180/120. The two sets must not be merged. A clinician chooses one. ESC gives
separate home thresholds. Home thresholds for the AHA set were not confirmed.

## Warning signs (for clinical review of the red-flag list)

- AHA heart attack warning signs (heart.org, reviewed 2024-12-12): chest discomfort; discomfort in one or
  both arms, the back, neck, jaw or stomach; shortness of breath; breaking out in a cold sweat; nausea;
  rapid or irregular heartbeat; feeling unusually tired; lightheadedness.
- American Stroke Association (stroke.org): B.E. F.A.S.T.: balance loss, eye (vision) changes, face
  drooping, arm weakness, speech difficulty, time to call emergency services.
- NHS stroke (nhs.uk, reviewed 2024-09-12): F.A.S.T., and call even if the symptoms have stopped.

All sources use 911 or 999. The app's emergency number is per country and configured (see SKILL.md §9).

## Emergency numbers (SKILL.md §9)

| Country | Ambulance | Source |
|---|---|---|
| Egypt (EG) | 123 | UK FCDO, Egypt travel advice, health: "Call 123 and ask for an ambulance." https://www.gov.uk/foreign-travel-advice/egypt/health (Egypt page "Updated: 27 October 2026", read 2026-11-28). Single source: the Egyptian government sites (mohp.gov.eg, egypt.gov.eg, sis.gov.eg) failed TLS when read. |

Any other region starts with no number; the patient types and confirms their own.

## Symptoms that route to the emergency flow (pending review)

- The seven AHA crisis symptoms above (heart.org "When To Call 911 About High Blood Pressure").
- Fainting, and sudden sweating with dizziness: required by the HeartBP product brief (SKILL.md §4).
  They are not on the AHA crisis page. The closest published signs are the AHA heart attack warning
  signs "breaking out in a cold sweat" and "lightheadedness" (heart.org, reviewed 2024-12-12).

## Entry plausibility (pending review)

Omron BP7100 (HEM-7121-Z2) instruction manual, specifications (omronhealthcare.com, document
im_bp7100_en_3787112-0c):

- cuff pressure range 0–299 mmHg, and "the monitor will not inflate above 299 mmHg"
- measurement range: pressure 20–280 mmHg, pulse 40–180 beats/min
- accuracy: pressure ±3 mmHg, pulse ±5% of reading

Proposed use:
- reject: systolic ≤ diastolic; any pressure > 299 mmHg
- confirm before saving: any pressure outside 20–280 mmHg; pulse outside 40–180 bpm

Values with no published source (named constants in `mobile/assets/clinical/default_categories.json`,
mirrored and checked in Go; all pending clinical review):
- pulse reject: below 1 or above 299 bpm (no source gives a pulse cap; set to the pressure cap)
- pressure reject below 1 mmHg (a zero or negative value is not a reading)
- trend notice: 3 or more readings above target, or in Stage 2 or higher without targets, within the
  last 7 days

Unit conversion (not a clinical value, so no review needed): NIST Special Publication 811, Appendix
B.9, "centimeter of mercury, conventional (cmHg) = 1.333 224 E+00 kPa", so 1 mmHg = 133.3224 Pa and
mmHg = kPa × 1000 / 133.3224. Round half away from zero to an integer after conversion.

Device validation context: Stergiou GS et al. Universal standard for the validation of blood pressure
measuring devices (AAMI/ESH/ISO). *J Hypertens* 2018;36(3):472–478. doi:10.1097/HJH.0000000000001634.
ISO 81060-2:2018 covers validation and does not define a display range (the standard is paywalled,
unconfirmed).

## Accessibility references used by heartbp-ui-design

- Android accessibility guide: touch targets at least 48×48 dp. Android 14 supports font scaling to
  200%.
- Apple HIG: default control size 44×44 pt (minimum 28×28 pt).
- WCAG 2.2: 1.4.1 Use of Color, 1.4.3 Contrast (4.5:1, large text 3:1), 1.4.4 Resize Text (200%),
  1.4.11 Non-text Contrast (3:1), 2.5.8 Target Size Minimum.
