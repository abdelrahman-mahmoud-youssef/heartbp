---
name: heartbp-ui-design
description: Visual design system for the HeartBP Expo / React Native app — aesthetic direction, typed design tokens provided through a theme context, the Arabic/Latin font pairing, layout and hierarchy rules, banned looks, accessibility for older adults (44pt/48dp targets, system font scaling to 200%), the emergency screen, and the screen review checklist. Use whenever building, restyling or reviewing any screen or component's appearance in mobile/; for a new screen load it together with heartbp-mobile-architecture. Applies frontend-design's principles to React Native and wins over frontend-design, expo-native-ui and expo-design-system on any visual detail. Not for state, routing or data (heartbp-mobile-architecture) or for the wording of clinical statuses and alerts (heartbp-clinical-safety).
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

All colors, type styles, spacing, radii, elevations, durations and touch sizes come from one typed
`Tokens` object in `src/core/theme/tokens.ts`. `ThemeProvider` supplies the active token set and
components read it with `useTokens()`. Styles are built from tokens with `useThemedStyles(makeStyles)`,
where `makeStyles(t: Tokens)` returns `StyleSheet.create({…})` at the bottom of the component file.

The first release ships one set, `light`. The structure takes a second set (dark) as another object of
the same `Tokens` type with its own checked contrast ratios, never by inverting colors. Nothing outside
`core/theme/` knows which set is active.

Bad:

```tsx
<Pressable style={{ padding: 16, backgroundColor: '#1D5C52', borderRadius: 8 }}>
  <Text style={{ fontSize: 18, color: 'white' }}>Save</Text>
</Pressable>
```

Good:

```tsx
export function SaveRow({ onSave }: { onSave: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const { t } = useTranslation();
  return (
    <View style={styles.row}>
      <PrimaryButton onPress={onSave} label={t('readings.saveButton')} />
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({ row: { paddingHorizontal: tokens.space.md, gap: tokens.space.sm } });
```

No hex or `rgb()` colors, numeric `fontSize`, raw padding or margin numbers, raw `borderRadius` or
duration numbers outside `core/theme/`. No `PlatformColor`, `DynamicColorIOS` or Material dynamic
(wallpaper) colors: status colors must look the same on every device.

## Typography

- **Alexandria** for screen titles and section headings. Its geometric Arabic and Latin give the app
  a recognisable voice.
- **Noto Sans Arabic** for body text, labels and every number. Its Western and Arabic-Indic digits are
  both tabular by default, so readings and times align in either digit system. Latin text uses **Noto
  Sans**. Each type token picks the family by script: the Arabic UI uses Noto Sans Arabic, the English
  UI uses Noto Sans.
- Fonts are embedded at build time with the expo-font config plugin. No runtime download and no
  `useFonts` for app fonts (offline-first, no third-party requests, no flash of system text).
- Reading numerals use `fontVariant: ['tabular-nums']` and render inside an LTR container
  (`direction: 'ltr'` on the View). `writingDirection` works on iOS only, so inside running Arabic text
  the value is also wrapped with `isolateLtr()` (heartbp-mobile-architecture).
- The type token for a role depends on the UI language (Noto Sans Arabic for Arabic, Noto Sans for
  English). `useTokens()` returns the set for the current language, so components never choose a font.
- Body text is never below 18 pt/dp. Labels are never below 16. Multi-line text has a line height of
  at least 1.5× the font size. Single-line headings, labels and buttons have at least 1.3×, so Arabic
  marks above and below the letters are not clipped. Line heights are tokens computed from the size.
- Emphasis is weight or size on a whole phrase. Never color one word in a sentence.

## Hierarchy

- A screen has at most one primary action, a full-width `PrimaryButton` in the primary color at the
  bottom of the content in reading order. Screens whose job is reading (history) may have
  none rather than invent one. Secondary actions are outlined or text buttons. Destructive actions are
  never primary.
- The global emergency button is not counted as the screen's primary action. It is always present in
  the same place with the same look.
- Headings describe the content in plain words. No eyebrow labels above headings.
- Structure carries information. Use dividers, numbering and the time rail only when the content is
  a list or a sequence.

## Banned looks

| Banned | Instead |
|---|---|
| Unstyled platform defaults: system blue tint, stock Material palette, wallpaper-driven dynamic color | The token palette, applied explicitly |
| Purple-blue or any decorative gradients | Flat ink and paper |
| Glass, blur and translucency: `expo-glass-effect`, Liquid Glass, `BlurView`, transparent headers or sheets | Opaque surfaces, borders for separation |
| Generic stock illustrations, 3D blobs, mascots | No illustration |
| Emoji as icons; icon-only controls | One icon family from `@expo/vector-icons`, always with a visible text label |
| The same rounded card grid on every screen | Lists on the time rail, full-width rows, a single summary block per screen |
| Centered walls of text | Start-aligned text, max about 60 characters per line |
| Cream background with terracotta accent; near-black with neon accent | The pharmacy-label palette |
| One radius and one soft shadow on everything | Radius by role (see tokens), borders before shadows |
| Fade-and-slide on every element, animated or autoplaying content | Motion only in response to a user action |
| Context menus, long-press previews, swipe-only actions | A visible button for every action |

## Accessibility for older adults

- **Touch targets:** every tappable element is at least **44×44 pt on iOS and 48×48 dp on Android**
  (`t.touchTarget`, from `Platform.select`). Grow the hit area with `minHeight`/`minWidth` and padding,
  not `hitSlop` alone. Primary buttons are at least 56 high (`t.primaryButtonHeight`) and full width on
  phones.
- **System font scaling:** text scales with the system setting up to **200%** (Android 14 offers 200%,
  iOS Larger Accessibility Sizes go beyond it) without clipping, overlap or lost actions.
  `allowFontScaling` stays on. Never set `maxFontSizeMultiplier` below 2. Qistak's 1.4 cap is not
  reused. No fixed `height` on anything that contains text. Use `minHeight`, `flexWrap` and scrolling.
- **Contrast:** body text at least 4.5:1, large text and non-text UI parts (borders, icons, focus
  rings, chart lines) at least 3:1. Every pair used for text in the tokens is checked by a unit test.
  New colors need a checked ratio.
- **Status is never color alone.** The UI shows only the findings defined in heartbp-clinical-safety
  (`withinTarget`, `aboveTarget`, `belowTarget`, `severeRange`, `guidelineCategory`). Each has a text
  label (wording owned by heartbp-clinical-safety), an icon (up arrow, down arrow, check, warning) and a
  status color from the tokens.
- **Screen readers:** every interactive element has `accessibilityRole` and an `accessibilityLabel` from
  the translation files when its visible text is not enough. Reading values have an
  `accessibilityLabel` that speaks the unit ("128 over 82 millimetres of mercury"). Focus order follows
  reading order.
- **Reduced motion:** `useReduceMotion()` in `core/theme` (from `AccessibilityInfo.isReduceMotionEnabled`
  and its change event). When on, every duration token becomes 0 and the root Stack uses
  `animation: 'none'` (native transitions do not read the tokens).
- No time-limited interactions, no swipe-only actions, no long-press-only actions.

## The emergency screen

The plainest, highest-contrast screen in the app.

- Reachable in one tap from home through the persistent emergency button. It is never blocked (rule
  owned by heartbp-clinical-safety §4).
- Pure white background, black text, one emergency red. No illustrations, no secondary navigation,
  no animation.
- Top to bottom: one sentence of what to do, then the full-width "Call ambulance" button (at least
  72 high), then "Alert my contacts", then "Find the nearest hospital", then the location status.
- Each button label states exactly what happens. Every action works offline.
- The ambulance button is visible before any network, location or hospital lookup finishes.
- On web the call button stays first and largest (a `tel:` link), the contacts follow as `tel:` links,
  and one line names texting, contact picking and location sharing as phone-app features.

## Screen review checklist

Run this on every new or changed screen, in Arabic and English.

Automated, in the screen's test and the theme tests:

- [ ] `src/core/theme/contrast.test.ts` passes: every text/background pair in every token set meets
      4.5:1 (body) or 3:1 (large text and UI parts).
- [ ] The screen test renders in Arabic and in English and finds every interactive element with
      `getByRole(role, { name })`, so each has a role and an accessible name.
- [ ] The screen test asserts that the emergency button is present by its `testID` on every screen
      except the emergency screen.
- [ ] The screen test asserts that pressable elements have `minHeight` of at least `t.touchTarget`.

Manual, by reading the code and running a development build:

- [ ] At 200% system font size (Android) and the largest accessibility size (iOS): no clipped Arabic
      marks, no overlap, no lost action, nothing cut off. Scroll reaches every action.
- [ ] At most one primary action, and it is the strongest element after the content.
- [ ] No raw values. Search the diff for `#`, `rgb(`, `fontSize: <number>`, `padding: <number>`,
      `margin: <number>`, `borderRadius: <number>`, `duration: <number>`, `height:`.
- [ ] No Liquid Glass from native chrome: tabs are expo-router's JavaScript `Tabs` and headers are the
      token-built custom header (heartbp-mobile-architecture, Routing).
- [ ] No string literals in components. Every string, accessibility label and hint is in both
      translation files.
- [ ] RTL: logical properties only (`marginStart`, `paddingEnd`, `start`/`end`), pointing icons mirror
      with direction, readings in LTR.
- [ ] Every status shows label, icon and color.
- [ ] Contrast computed for any color not in the token table.
- [ ] TalkBack and VoiceOver pass: focus order follows reading order, and values are spoken with units.
- [ ] None of the banned looks.
- [ ] Empty and error states say what happened and what to do next.
