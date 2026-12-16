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
  pressedOpacity: number;
  primaryButtonHeight: number;
  emergencyButtonHeight: number;
  chartHeight: number;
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

Direction B, warm and friendly (chosen 2026-12-03): warm off-white paper, deep navy for type and the
main actions, a soft coral used only for marks and quiet surfaces, never for text on white.

| Token | Hex | Use | Contrast |
|---|---|---|---|
| `paper` | `#FAF4EC` | app background | — |
| `surface` | `#FFFFFF` | cards, inputs, sheets | — |
| `sunken` | `#F3EBE1` | segmented tracks, quiet notices, hover rows | ink 11.84:1 |
| `ink` | `#1D2B4C` | primary text and icons (deep navy) | 12.79:1 on paper |
| `inkMuted` | `#59627A` | secondary text | 5.57:1 on paper |
| `primary` | `#1D2B4C` | primary buttons, selected chips | 12.79:1 on paper |
| `primaryPressed` | `#101A30` | hover and pressed primary | white 17.32:1 |
| `onPrimary` | `#FFFFFF` | text on primary | 13.98:1 |
| `accent` | `#F2876E` | soft coral marks on navy only (brand heart, the hero circle), never text | 5.64:1 on navy |
| `accentSoft` | `#FDEDE7` | secondary buttons, selected rows, the active tab pill | ink 12.28:1 |
| `accentInk` | `#B84C33` | coral for marks on white: the chart target line and its label | 5.10:1 on surface |
| `nowMark / nowSoft` | `#B84C33` | the current dose and its row (same coral pair) | as accentInk / accentSoft |
| `outline` | `#857A6B` | input, chip and checkbox borders | 4.21:1 on surface, 3.85:1 on paper |
| `divider` | `#ECE3D8` | decorative row dividers, no meaning | — |
| `focus` | `#1D2B4C` | focus rings and focused input borders | 12.79:1 on paper |
| `chartBar` | `#6E7B9C` | the daily range bars | 4.22:1 on surface |
| `rail / onRail / onRailMuted` | `#1D2B4C` | desktop side navigation (navy) and its text | white 13.98:1, muted 9.06:1 |
| `statusWithin / Soft` | `#17784A` | withinTarget label, icon and badge | 4.80:1 on its soft |
| `statusAbove / Soft` | `#8F4B00` | aboveTarget | 5.96:1 on its soft |
| `statusBelow / Soft` | `#24507F` | belowTarget | 7.09:1 on its soft |
| `statusSevere / Soft` | `#B42318` | severeRange | 5.75:1 on its soft |
| `onStatusSevere` | `#FFFFFF` | text on red | 6.57:1 |
| `emergency / emergencyPressed` | `#B42318` | emergency buttons and their hover/pressed | white 6.57:1 / 9.07:1 |
| `emergencyBackground` | `#FFFFFF` | emergency screen | ink 13.98:1 |

`guidelineCategory` uses `inkMuted` text with no status color, because it is not a finding against
the patient's own targets.

`nowMark` on `nowSoft` (4.21:1) is used only for the marker shape and large text, never for body text.

## Type scale

One family, **Readex Pro** (400, 500, 600, 700), for Arabic and Latin alike. Sizes in pt/dp, scaled by
the system font setting; `lineHeight` stores `fontSize × ratio`, rounded up.

| Token | Weight | Size | Line height | Use |
|---|---|---|---|---|
| `display` | 600 | 104 | 1.1 | the latest reading on wide screens |
| `readingNumeral` | 600 | 72 | 1.15 | the latest reading on phones |
| `title` | 700 | 30 | 1.35 | screen titles |
| `heading` | 600 | 22 | 1.4 | card and section headings, compact readings |
| `bodyLarge` | 400 | 20 | 1.55 | list titles, inputs |
| `body` | 400 | 18 | 1.55 | running text |
| `label` | 500 | 16 | 1.45 | labels, meta lines, tabs, chips |
| `button` | 600 | 18 | 1.35 | button labels |

## Fonts

Readex Pro (SIL Open Font License 1.1, licence in the package) comes from `@expo-google-fonts/readex-pro`
0.4.1, pinned exactly. `core/theme/app-fonts.ts` loads the four bundled files with `useFonts` under the
names `ReadexPro-Regular`, `-Medium`, `-SemiBold` and `-Bold` on every platform, so a development build
made before the change still shows them; the files ship with the app, so nothing is downloaded at
runtime. The printed report embeds Regular and SemiBold.

Chosen over IBM Plex Sans Arabic and Noto Sans Arabic for direction B: open, rounded Arabic and Latin
shapes from one designer that stay clear at 104. Its digits are proportional (no `tnum`), so numbers that
must line up sit in their own fixed columns instead of relying on tabular figures.

## Spacing

`xs 4`, `sm 8`, `md 16`, `lg 24`, `xl 32`, `xxl 48`, `xxxl 64`. Phone side padding is `md`, wide
screens `xxl`. Cards pad `lg`; sections are separated by `lg` on phones and `xl` on wide screens.

## Touch sizes

| Token | iOS | Android | Use |
|---|---|---|---|
| `touchTarget` | 44 | 48 | minimum `minHeight`/`minWidth` of anything tappable |
| `primaryButtonHeight` | 56 | 56 | primary action |
| `emergencyButtonHeight` | 72 | 72 | "Call ambulance" |
| `chartHeight` | 200 | 200 | the plot area of the readings chart |
| `iconSize` / `iconSizeSmall` | 24 / 18 | 24 / 18 | icons in controls / in meta lines |
| `checkboxSize` | 28 | 28 | the checkbox square |
| `logoSize` | 36 | 36 | the HeartBP mark beside the name (side navigation, sign-in page) |
| `railWidth` | 280 | 280 | the desktop side navigation |

Values come from `Platform.select`. They are minimums, so text at 200% grows the control.
`pressedOpacity` (0.85) is the pressed-state feedback for buttons.

## Radii by role

| Token | Value | Use |
|---|---|---|
| `radius.card` | 28 | cards and the map |
| `radius.control` | 18 | inputs, selects, notices, list rows |
| `radius.pill` | 999 | buttons, chips, segmented controls, badges, the side-navigation items |
| `radius.sheet` | 28 | bottom sheets, dialogs |
| `radius.none` | 0 | — |

## Elevation

`flat` for rows and controls. `raised` for cards, the settings button and the selected segment:
`0 2px 0 rgba(29,43,76,.04), 0 18px 40px -24px rgba(29,43,76,.28)` (`boxShadow`, both platforms on the
New Architecture). `floating` for the floating add button only (added 2026-12-15):
`0 4px 8px rgba(29,43,76,.16), 0 12px 28px -8px rgba(29,43,76,.36)`, so it reads above the cards it
passes over. Cards are separated by shadow and space, not borders.

## Motion

`quick` 150 ms for state changes such as a selection or a check. `standard` 250 ms for sheets and other
transitions the app animates itself. Native stack transitions keep the platform default and are turned
off (`animation: 'none'`) when reduce motion is on. Easing `Easing.out(Easing.cubic)`. Every duration is
0 when `useReduceMotion()` is true.

## Breakpoints

`medium` from 600 and `wide` from 1000 logical pixels (`useLayout()`). Phones: one column, bottom tabs.
`medium`: the column is capped at 720 and centered, and paired cards sit side by side. `wide`: the navy
side navigation on the start side (280), content capped at 1180 (720 for forms) and centered in the
remaining space, and the multi-column layouts (Today 7/5, hospitals list beside the map).

## App icon and logo

The mark is a coral heart (`accent`) crossed by a pulse line, on navy (`ink`). `mobile/assets/images`
holds the app icon (`icon.png`, used for iOS and Android), the Android adaptive layers (navy background,
the mark inside the 66% safe zone, and a white monochrome version), the splash mark on paper, the web
`favicon.png`, and `logo-on-light.png` / `logo-on-dark.png` for the `Logo` component. No glass or
translucency in any icon (banned looks).
