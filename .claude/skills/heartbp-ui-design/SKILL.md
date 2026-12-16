---
name: heartbp-ui-design
description: Visual design system for the HeartBP Expo / React Native app — aesthetic direction, typed design tokens provided through a theme context, the Arabic/Latin font pairing, layout and hierarchy rules, banned looks, accessibility for older adults (44pt/48dp targets, system font scaling to 200%), the emergency screen, and the screen review checklist. Use whenever building, restyling or reviewing any screen or component's appearance in mobile/; for a new screen load it together with heartbp-mobile-architecture. Applies frontend-design's principles to React Native and wins over frontend-design, expo-native-ui and expo-design-system on any visual detail. Not for state, routing or data (heartbp-mobile-architecture) or for the wording of clinical statuses and alerts (heartbp-clinical-safety).
---

# HeartBP UI design

Token values and font setup are in [references/tokens.md](references/tokens.md). Run the checklist at
the end of this file before calling any UI work done.

## Direction: warm and friendly (chosen 2026-12-03)

Warm off-white paper, deep navy for type and the main actions, and a soft coral used only for small
marks and quiet surfaces. Large rounded cards, pill buttons and friendly round icons make it
approachable for older patients; one family, Readex Pro, carries Arabic and Latin.

Where the boldness goes: **the reading numeral**. The latest reading sits large, LTR, with its unit,
time and status badge on the navy hero card on Today. Everything else stays quiet.

Layout: phones are one column with five bottom tabs, each an icon and a short label: Home, Readings, Medications, Assistant and More (decided 2026-12-11). Settings, health tools and linked devices live in More as grouped rows with icons and chevrons. Home has the status card, one primary "record your blood pressure" button, today's doses and a grid of quick-action tiles. From 600 paired
cards sit side by side; from 1000 a navy side navigation sits on the start side and screens use
multi-column layouts. On the web the navigation is on every page once linked: the side
navigation from 1000, the bottom icon bar below it (decided 2026-12-04). Text is start-aligned.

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

- **Readex Pro** for every role and both languages (references/tokens.md, Fonts). It is bundled with
  the app and loaded from the package with `useFonts`, so nothing is fetched at runtime.
- Reading numerals render inside an LTR container
  (`direction: 'ltr'` on the View). `writingDirection` works on iOS only, so inside running Arabic text
  the value is also wrapped with `isolateLtr()` (heartbp-mobile-architecture).
- `useTokens()` returns the type set for the current language, so components never choose a font.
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
| An icon that only looks medical (the asterisk for hospitals, a first-aid kit for medications) | The icon of the thing itself (table below) |
| Cards with nothing to group | A card per real group: the latest reading, targets, a chart, a list |
| Centered walls of text | Start-aligned text, max about 60 characters per line |
| Near-black with neon accent; coral used for text or large fills | The direction B palette: coral for marks and soft surfaces only |
| One radius on everything | Radius by role (see tokens): cards 28, controls 18, buttons and chips as pills |
| Fade-and-slide on every element, animated or autoplaying content | Motion only in response to a user action, except the web emergency button's one short shake (below) |
| Context menus, long-press previews, swipe-only actions | A visible button for every action |

## Icons and controls (decided 2026-12-15)

One family, **MaterialCommunityIcons**, through `core/ui/icon.tsx`; it replaced Ionicons, which has no pill,
hospital or robot. Each feature has one icon everywhere it appears:

| Feature | Icon |
|---|---|
| Home | `home-outline` / `home` |
| Readings | `heart-pulse` |
| Medications | `pill` |
| Assistant | `robot-outline` / `robot` (the chat avatar `robot-happy-outline`) |
| More | `menu` |
| Hospitals, nearest hospital | `hospital-building` |
| Symptom check | `stethoscope` |
| Breathing | `meditation` |
| Doctor report | `file-document-outline` |
| Emergency, call | `phone` |
| Back / next in lists | `arrow-left` / `chevron-right`, both `directional` so they mirror in Arabic |

The control set, all in `core/ui`: `PrimaryButton` (filled navy, light haptic, disabled state),
`SecondaryButton` (soft fill or outline, `destructive` tone for deleting), `QuietButton` (text),
`BackButton` (back and close), `FloatingActionButton` (a labelled navy pill at the bottom end, light haptic;
the add action on the Readings and Medications tabs, with the list scrolling clear of it),
`QuickActionTile` (two per row; an odd last tile takes the full row), `ListRow` (leading icon, chevron) and
`ChoiceChips` (chips, or a segmented track whose options share the width equally and never wrap to a second
line). The floating button is the one exception to "the primary action sits at the bottom of the content":
on a long list it must stay reachable.

## Accessibility for older adults

- **Touch targets:** every tappable element is at least **44×44 pt on iOS and 48×48 dp on Android**
  (`t.touchTarget`, from `Platform.select`). Grow the hit area with `minHeight`/`minWidth` and padding,
  not `hitSlop` alone. Primary buttons are at least 56 high (`t.primaryButtonHeight`) and full width on
  phones.
- **System font scaling:** text scales with the system setting up to **200%** (Android 14 offers 200%,
  iOS Larger Accessibility Sizes go beyond it) without clipping, overlap or lost actions.
  `allowFontScaling` stays on. Never set `maxFontSizeMultiplier` below 2. Qistak's 1.4 cap is not
  reused. No fixed `height` on anything that contains text. Use `minHeight`, `flexWrap` and scrolling.
  Two exceptions (decided 2026-12-15): the five tab labels share one row and shrink to fit
  (`adjustsFontSizeToFit`, `minimumFontScale` 0.5), because single words such as "الرئيسية" cannot wrap
  and a wrapped bar ran the labels together; and from a font scale of 1.5 the top bar shows the logo mark
  without the name, so the emergency button stays on the same row.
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

Pushed pages (decided 2026-12-15): the top bar holds the back control at the start ("رجوع"/"Back" and an
arrow that mirrors in Arabic) and the emergency button at the end; the page title is the large heading
below it. The emergency screen is a full-screen page with a quiet "اقفل"/"Close" control at the top end; it is
never filled or larger than the call button.

The persistent emergency button (decided 2026-12-11): a red pill with a phone icon and the visible label
"طوارئ"/"Emergency" in the top bar of every screen, at the end of the bar (the brand mark sits at the start;
in the wide side navigation layout the bar holds only the button). There is no floating button and no bar
above the tabs. It does not animate. The assistant is the fourth tab. The chat looks like a messaging app:
bubbles, a composer with icon-only mic and send buttons (spoken labels), typing dots, and new messages that
fade in; its red call-123 button is pinned above the messages.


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
