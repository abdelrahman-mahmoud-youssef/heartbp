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

When systolic and diastolic fall in different categories, the higher category applies.

AHA patient guidance above 180/120 (heart.org "Hypertensive crisis: when you should call 911", reviewed
2025-08-14): wait at least one minute and measure again. If it is still that high and there are
symptoms (chest pain, shortness of breath, back pain, numbness, weakness, change in vision, difficulty
speaking), call emergency services and "do not wait to see whether your blood pressure comes down on
its own". Without symptoms, contact the healthcare professional as soon as possible.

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

## Entry plausibility (pending review)

Omron BP7100 (HEM-7121-Z2) instruction manual, specifications (omronhealthcare.com, document
im_bp7100_en_3787112-0c):

- cuff pressure range 0–299 mmHg, and "the monitor will not inflate above 299 mmHg"
- measurement range: pressure 20–280 mmHg, pulse 40–180 beats/min
- accuracy: pressure ±3 mmHg, pulse ±5% of reading

Proposed use:
- reject: systolic ≤ diastolic; any pressure > 299 mmHg
- confirm before saving: any pressure outside 20–280 mmHg; pulse outside 40–180 bpm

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
