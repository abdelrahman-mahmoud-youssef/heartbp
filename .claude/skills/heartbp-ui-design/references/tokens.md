# HeartBP design tokens

Contrast ratios were computed with the WCAG 2.2 relative-luminance formula. Recompute for any
change.

## Color roles

| Token | Hex | Use | Contrast |
|---|---|---|---|
| `paper` | `#F4F6F3` | app background | — |
| `surface` | `#FFFFFF` | sheets, inputs, the summary block | — |
| `ink` | `#15302C` | primary text and icons | 12.96:1 on paper |
| `inkMuted` | `#4A5F5A` | secondary text | 6.28:1 on paper |
| `primary` | `#1D5C52` | primary buttons, selected states | 7.14:1 on paper |
| `onPrimary` | `#FFFFFF` | text on primary | 7.76:1 |
| `nowMark` | `#94600F` | the "now" marker on the time rail | 4.91:1 on paper, 4.21:1 on nowSoft |
| `nowSoft` | `#F3E3C4` | background of the current dose row | ink 11.13:1 |
| `outline` | `#7A8C87` | input borders, dividers that carry meaning | 3.26:1 on paper |
| `statusWithin` | `#2F6B3B` | `withinTarget` label and icon | 5.88:1 on paper |
| `statusAbove` | `#8A4B00` | `aboveTarget` label and icon | 6.26:1 on paper |
| `statusBelow` | `#24507F` | `belowTarget` label and icon | 7.64:1 on paper |
| `statusSevere` | `#A8201A` | `severeRange` label and icon | 6.69:1 on paper |
| `onStatusSevere` | `#FFFFFF` | text on a `statusSevere` fill | 7.28:1 |

`guidelineCategory` uses `inkMuted` text with no status color, because it is not a finding against
the patient's own targets.
| `emergency` | `#B3121B` | emergency button and screen accent | white on it 6.96:1 |
| `emergencyBackground` | `#FFFFFF` | emergency screen | black text 21:1 |

A dark theme is not part of the first release. Adding one means a second token set with its own
checked ratios, not inverted colors.

## Type scale

Sizes in logical pixels, scaled by the system text scaler. Headings use Alexandria; everything else
uses Noto Sans Arabic with Noto Sans as the Latin fallback.

| Token | Family | Size | Weight | Line height |
|---|---|---|---|---|
| `readingNumeral` | Noto Sans Arabic, tabular figures | 56 | 600 | 1.1 |
| `title` | Alexandria | 28 | 700 | 1.3 |
| `heading` | Alexandria | 22 | 600 | 1.35 |
| `bodyLarge` | Noto Sans Arabic | 20 | 400 | 1.55 |
| `body` | Noto Sans Arabic | 18 | 400 | 1.55 |
| `label` | Noto Sans Arabic | 16 | 500 | 1.4 |
| `button` | Noto Sans Arabic | 18 | 600 | 1.3 |

The bundled font files are variable fonts, so each style sets both `fontWeight` and
`fontVariations: [FontVariation.weight(w)]`. Without the variation axis the renderer can fall back to
the default instance.

```yaml
flutter:
  fonts:
    - family: Alexandria
      fonts:
        - asset: assets/fonts/Alexandria[wght].ttf
    - family: NotoSansArabic
      fonts:
        - asset: assets/fonts/NotoSansArabic[wdth,wght].ttf
    - family: NotoSans
      fonts:
        - asset: assets/fonts/NotoSans[wdth,wght].ttf
```

Body styles set `fontFamily: 'NotoSansArabic'` and `fontFamilyFallback: ['NotoSans']`.
All three families are SIL Open Font License 1.1. Ship the license text in the app's license page with
`LicenseRegistry.addLicense`.

Why this pairing: Noto Sans Arabic is the only candidate checked whose Western and Arabic-Indic digits
are both tabular by default. It has the widest weight range, plus a width axis that helps long Arabic
labels at 200% scale. Alexandria is an Egyptian-designed geometric Arabic/Latin family (Mohamed Gaber,
Julieta Ulanovsky). It gives headings character and is never used for numbers, because its figures are
proportional. Candidates checked and rejected: IBM Plex Sans Arabic (proportional Arabic-Indic
digits), Readex Pro, Cairo, Tajawal and Almarai (proportional digits), Rubik (tabular Latin digits
only). Source: google/fonts METADATA.pb and the font files, inspected on 2026-11-21.

## Spacing

`xs 4`, `sm 8`, `md 16`, `lg 24`, `xl 32`, `xxl 48`. Screen side padding is `md`. Sections are separated
by `xl`.

## Radii by role

| Token | Value | Use |
|---|---|---|
| `radiusControl` | 10 | buttons, inputs, chips |
| `radiusSheet` | 20 | bottom sheets, dialogs (top corners only) |
| `radiusNone` | 0 | full-width list rows on the time rail |

## Elevation

`flat 0` for everything by default, with separation by `outline` borders or spacing. `raised 2` only for
bottom sheets and the floating emergency button.

## Motion

`quick 150ms` for state changes such as a selection or a check. `standard 250ms` for sheets and route
transitions. Curve `Curves.easeOutCubic`. All become `Duration.zero` when
`MediaQuery.disableAnimationsOf(context)` is true.

## Breakpoints

`compact < 600` and `medium ≥ 600` logical pixels of available width (`LayoutBuilder`). On `medium`
the content column is capped at 640 and centered. No tablet-specific layouts beyond that.
