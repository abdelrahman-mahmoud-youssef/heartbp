---
name: heartbp-ui-design
description: Visual design system for the HeartBP Flutter app — aesthetic direction, design tokens in a ThemeExtension, the Arabic/Latin font pairing, layout and hierarchy rules, banned looks, accessibility for older adults, the emergency screen, and the screen review checklist. Use whenever building, restyling or reviewing any screen or widget's appearance in mobile/; for a new screen load it together with heartbp-flutter-architecture. Applies frontend-design's principles to Flutter and wins over frontend-design and flutter-build-responsive-layout on any Flutter detail. Not for state, routing or data (heartbp-flutter-architecture) or for the wording of clinical statuses and alerts (heartbp-clinical-safety).
---

# HeartBP UI design

Token values and font setup are in [references/tokens.md](references/tokens.md). Run the checklist at
the end of this file before calling any UI work done.

## Direction: the pharmacy label

The app is a calm, precise instrument that an older person trusts the way they trust a printed
prescription label: dark ink on mineral-white paper, generous type, numbers that line up, nothing
decorative. One warm ochre mark says "this is now" (the next dose, today's reading). Everything else
is ink, paper and the reading-status colors.

Where the boldness goes: **the reading numeral**. A blood pressure value is set large in tabular
figures, LTR, with its unit, its time and its status label. It is the most characteristic thing in
this app's world and gets the visual weight. Everything around it stays quiet.

Layout concept: the day is a timeline. Doses and readings sit on a vertical time rail in the order
they happen (a real sequence, so the rail and times are information, not decoration). Text is
start-aligned. Nothing but the reading numeral is centered.

## Tokens, never raw values

All colors, type styles, spacing, radii, elevations and durations come from `HeartTokens`, a
`ThemeExtension<HeartTokens>`, mapped into `ThemeData`. Read them with `context.tokens`.

Bad:

```dart
Container(
  padding: const EdgeInsets.all(16),
  color: const Color(0xFF1D5C52),
  child: const Text('Save', style: TextStyle(fontSize: 18)),
)
```

Good:

```dart
final t = context.tokens;
Padding(
  padding: EdgeInsetsDirectional.all(t.space.md),
  child: FilledButton(onPressed: onSave, child: Text(l10n.saveReading)),
)
```

No `Color(0x…)`, `Colors.*`, numeric font sizes, `EdgeInsets` literals, `BorderRadius.circular(n)` or
`Duration(milliseconds: n)` outside `core/theme/`.

## Typography

- **Alexandria** for screen titles and section headings. Its geometric Arabic and Latin give the app
  a recognisable voice.
- **Noto Sans Arabic** for body text, labels and every number. Its Western and Arabic-Indic digits are
  both tabular by default, so readings and times align in either digit system. Latin text falls
  back to **Noto Sans**.
- Fonts are bundled in `assets/fonts/`. No runtime font download (offline-first, and no third-party
  requests).
- Reading numerals always use `FontFeature.tabularFigures()` and are wrapped in LTR `Directionality`.
- Body text is never below 18 sp. Labels are never below 16 sp. Multi-line text has a line height of
  at least 1.5. Single-line headings, labels and buttons have at least 1.3, so Arabic marks above and
  below the letters are not clipped.
- Emphasis is weight or size on a whole phrase. Never color one word in a sentence.

## Hierarchy

- A screen has at most one primary action, a `FilledButton` in the primary color at the bottom of the
  content in reading order. Screens whose job is reading (history, education) may have none rather than
  invent one. Secondary actions are `OutlinedButton` or `TextButton`. Destructive actions are never
  primary.
- The global emergency button is not counted as the screen's primary action. It is always present in
  the same place with the same look.
- Headings describe the content in plain words. No eyebrow labels above headings.
- Structure carries information. Use dividers, numbering and the time rail only when the content is
  a list or a sequence.

## Banned looks

| Banned | Instead |
|---|---|
| Default Material 3 left unstyled (baseline purple seed, stock `ColorScheme.fromSeed`) | The token palette mapped into an explicit `ColorScheme` |
| Purple-blue or any decorative gradients | Flat ink and paper |
| Glassmorphism, blur backdrops, translucent cards | Opaque surfaces, borders for separation |
| Generic stock illustrations, 3D blobs, mascots | No illustration, or a real photo or diagram in education content |
| Emoji as icons | Flutter's built-in rounded icons (`Icons.*_rounded`) with a text label |
| The same rounded card grid on every screen | Lists on the time rail, full-width rows, a single summary block per screen |
| Centered walls of text | Start-aligned text, max about 60 characters per line |
| Cream background with terracotta accent; near-black with neon accent | The pharmacy-label palette |
| One radius and one soft shadow on everything | Radius by role (see tokens), borders before shadows |
| Fade-and-slide on every element | Motion only in response to a user action |

## Accessibility for older adults

- Every tappable target is at least **48×48 dp**. Primary buttons are at least 56 dp high and full
  width on phones.
- Text scales with the system up to **200%** (Android 14 offers 200%) without clipping, overlap or
  lost actions. Do not clamp the text scaler below 2.0. Layouts use `Wrap`, `Flexible` and scrolling,
  never fixed heights around text.
- Contrast: body text at least 4.5:1, large text and non-text UI parts (borders, icons, focus rings,
  chart lines) at least 3:1. The token palette is pre-checked. New colors need a checked ratio.
- **Status is never color alone.** The UI shows only the findings defined in heartbp-clinical-safety
  (`withinTarget`, `aboveTarget`, `belowTarget`, `severeRange`, `guidelineCategory`). Each has a text
  label (wording owned by heartbp-clinical-safety), an icon (up arrow, down arrow, check, warning) and a
  status color from the tokens.
- Every icon-only control has a `Semantics` label or `tooltip` from ARB. Reading values have semantics
  that speak the unit ("128 over 82 millimetres of mercury").
- Respect `MediaQuery.disableAnimationsOf(context)`: durations become zero.
- No time-limited interactions, no swipe-only actions, no long-press-only actions.

## The emergency screen

The plainest, highest-contrast screen in the app.

- Reachable in one tap from home through the persistent emergency button. It is never blocked (rule
  owned by heartbp-clinical-safety §4).
- Pure white background, black text, one emergency red. No illustrations, no secondary navigation,
  no animation.
- Top to bottom: one sentence of what to do, then the full-width "Call ambulance" button (at least
  72 dp high), then "Alert my contacts", then the location status.
- Each button label states exactly what happens. Every action works offline.
- The ambulance button is visible before any network, location or hospital lookup finishes.

## Screen review checklist

Run this on every new or changed screen, in Arabic and English, at 100% and 200% text scale.

Automated, in the screen's widget test (Arabic and English, `textScale` 1.0 and 2.0):

- [ ] `expect(tester.takeException(), isNull)` after pumping, so no overflow or layout errors at 2.0.
- [ ] `await expectLater(tester, meetsGuideline(androidTapTargetGuideline))`.
- [ ] `await expectLater(tester, meetsGuideline(labeledTapTargetGuideline))`.
- [ ] `await expectLater(tester, meetsGuideline(textContrastGuideline))`.
- [ ] Emergency button found by its `Key` on every screen except the emergency screen.

Manual, by reading the code and running the screen:

- [ ] At most one primary action, and it is the strongest element after the content.
- [ ] No raw colors, sizes, radii or durations. Search the diff for `Color(`, `Colors.`, `EdgeInsets.`,
      `fontSize:`, `Duration(`.
- [ ] No string literals in widgets. Every string, semantics label and tooltip is in both ARB files.
- [ ] RTL: no `left`/`right` insets or alignments, pointing icons mirrored, readings in LTR.
- [ ] Every status shows label, icon and color.
- [ ] Contrast computed for any color not in the token table.
- [ ] TalkBack or VoiceOver pass: focus order follows reading order, and values are spoken with units.
- [ ] None of the banned looks.
- [ ] Empty and error states say what happened and what to do next.
