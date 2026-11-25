# HeartBP design tokens

Contrast ratios were computed with the WCAG 2.2 relative-luminance formula. Recompute for any
change. `src/core/theme/contrast.test.ts` recomputes them on every test run.

## Shape of the token object

```ts
type Shared = {
  space: { xs: number; sm: number; md: number; lg: number; xl: number; xxl: number };
  radius: { control: number; sheet: number; none: 0 };
  elevation: { flat: ViewStyle; raised: ViewStyle };
  motion: { quick: number; standard: number; easing: EasingFunction };
  touchTarget: number;
  primaryButtonHeight: number;
  emergencyButtonHeight: number;
  breakpoint: { medium: number; contentMaxWidth: number };
};

export type TokenSet = Shared & {
  color: Record<ColorRole, string>;
  typeByLanguage: Record<'ar' | 'en', Record<TypeRole, TextStyle>>;
};

export type Tokens = Shared & { color: Record<ColorRole, string>; type: Record<TypeRole, TextStyle> };

export const light = { /* values below */ } satisfies TokenSet;
export const tokenSets = { light } as const;
```

`ThemeProvider` takes `tokenSets.light` and the current language and gives components a resolved
`Tokens`: `type` is `typeByLanguage[language]`, and every motion duration is 0 when reduce motion is on.
Components see only `Tokens`. A dark theme, when it is decided, is a second object that
`satisfies TokenSet`, gets its own rows in the contrast test, and is selected in `ThemeProvider` only.

## Color roles (`light`)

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
| `emergency` | `#B3121B` | emergency button and screen accent | white on it 6.96:1 |
| `emergencyBackground` | `#FFFFFF` | emergency screen | black text 21:1 |

`guidelineCategory` uses `inkMuted` text with no status color, because it is not a finding against
the patient's own targets.

`nowMark` on `nowSoft` (4.21:1) is used only for the marker shape and large text, never for body text.

## Type scale

Sizes in points (iOS) or density-independent pixels (Android), scaled by the system font setting.
`lineHeight` in React Native is an absolute value, so each token stores `fontSize × ratio`, rounded up.

| Token | Family (Arabic UI / English UI) | Size | Weight | Line height |
|---|---|---|---|---|
| `readingNumeral` | Noto Sans Arabic / Noto Sans, `fontVariant: ['tabular-nums']` | 56 | 600 | 1.1 (62) |
| `title` | Alexandria | 28 | 700 | 1.3 (37) |
| `heading` | Alexandria | 22 | 600 | 1.35 (30) |
| `bodyLarge` | Noto Sans Arabic / Noto Sans | 20 | 400 | 1.55 (31) |
| `body` | Noto Sans Arabic / Noto Sans | 18 | 400 | 1.55 (28) |
| `label` | Noto Sans Arabic / Noto Sans | 16 | 500 | 1.4 (23) |
| `button` | Noto Sans Arabic / Noto Sans | 18 | 600 | 1.3 (24) |

`readingNumeral` at 1.1 holds only digits and `/`, which have no marks above or below.

## Fonts

All three families are SIL Open Font License 1.1. The license texts ship in `assets/fonts/` and in
the app's licenses screen.

The app bundles one static file per weight, which works the same on both platforms (expo-font 58 can
set variable-font axes on Android, but iOS selection by weight is simpler with static files): Alexandria 600 and 700; Noto Sans Arabic and Noto Sans 400, 500 and
600. The family downloads from Google Fonts include a `static/` folder with these instances. Check the
files when bundling; if a weight is missing, add it from the family's upstream release, not from a
third-party mirror.

```ts
["expo-font", {
  android: {
    fonts: [
      { fontFamily: "Noto Sans Arabic", fontDefinitions: [
        { path: "./assets/fonts/NotoSansArabic-Regular.ttf", weight: 400 },
        { path: "./assets/fonts/NotoSansArabic-Medium.ttf", weight: 500 },
        { path: "./assets/fonts/NotoSansArabic-SemiBold.ttf", weight: 600 } ] },
      // NotoSans and Alexandria the same way
    ],
  },
  ios: { fonts: ["./assets/fonts/NotoSansArabic-Regular.ttf", /* every file */] },
}]
```

React Native has no per-style fallback list. A glyph missing from the chosen family (a Latin name inside
Arabic text) falls back to the system font, which is acceptable for those few characters.

Type tokens set `fontFamily` and `fontWeight` together. iOS uses the family name stored inside the font
file ("Noto Sans Arabic"); Android uses the `fontFamily` given in the plugin config. Use the iOS name in
the Android config too, so one token value works on both. Confirm the names on the first development
build.

Why this pairing: Noto Sans Arabic is the only candidate checked whose Western and Arabic-Indic digits
are both tabular by default, and it has the widest weight range. Alexandria is an Egyptian-designed
geometric Arabic/Latin family (Mohamed Gaber, Julieta Ulanovsky). It gives headings character and is
never used for numbers, because its figures are proportional. Candidates checked and rejected: IBM Plex
Sans Arabic (proportional Arabic-Indic digits), Readex Pro, Cairo, Tajawal and Almarai (proportional
digits; Cairo, Tajawal and Almarai are Qistak's choices and are not reused for that reason), Rubik
(tabular Latin digits only). Source: google/fonts METADATA.pb and the font files, inspected on
2026-11-21.

## Spacing

`xs 4`, `sm 8`, `md 16`, `lg 24`, `xl 32`, `xxl 48`. Screen side padding is `md`. Sections are separated
by `xl`.

## Touch sizes

| Token | iOS | Android | Use |
|---|---|---|---|
| `touchTarget` | 44 | 48 | minimum `minHeight`/`minWidth` of anything tappable |
| `primaryButtonHeight` | 56 | 56 | primary action |
| `emergencyButtonHeight` | 72 | 72 | "Call ambulance" |

Values come from `Platform.select`. They are minimums, so text at 200% grows the control.

## Radii by role

| Token | Value | Use |
|---|---|---|
| `radius.control` | 10 | buttons, inputs, chips |
| `radius.sheet` | 20 | bottom sheets, dialogs (top corners only, `borderTopStartRadius`/`borderTopEndRadius`) |
| `radius.none` | 0 | full-width list rows on the time rail |

## Elevation

`flat` (no shadow) for everything by default, with separation by `outline` borders or spacing. `raised`
only for bottom sheets and the floating emergency button: `boxShadow: '0 1px 3px rgba(21, 48, 44, 0.24)'`.
React Native supports `boxShadow` on both platforms with the New Architecture. Check the rendering once
on a development build.

## Motion

`quick` 150 ms for state changes such as a selection or a check. `standard` 250 ms for sheets and other
transitions the app animates itself. Native stack transitions keep the platform default and are turned
off (`animation: 'none'`) when reduce motion is on. Easing `Easing.out(Easing.cubic)`. Every duration is
0 when `useReduceMotion()` is true.

## Breakpoints

`compact` below 600 and `medium` from 600 logical pixels of window width (`useWindowDimensions`). On
`medium` the content column is capped at 640 and centered. No tablet-specific layouts beyond that.
