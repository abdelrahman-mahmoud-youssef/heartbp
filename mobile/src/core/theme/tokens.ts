import {
  Easing,
  Platform,
  type EasingFunction,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import type { Language } from '@/core/i18n/language';

export type ColorRole =
  | 'paper'
  | 'surface'
  | 'sunken'
  | 'ink'
  | 'inkMuted'
  | 'primary'
  | 'primaryPressed'
  | 'onPrimary'
  | 'accent'
  | 'accentSoft'
  | 'accentInk'
  | 'nowMark'
  | 'nowSoft'
  | 'outline'
  | 'divider'
  | 'focus'
  | 'chartBar'
  | 'rail'
  | 'onRail'
  | 'onRailMuted'
  | 'statusWithin'
  | 'statusWithinSoft'
  | 'statusAbove'
  | 'statusAboveSoft'
  | 'statusBelow'
  | 'statusBelowSoft'
  | 'statusSevere'
  | 'statusSevereSoft'
  | 'onStatusSevere'
  | 'destructive'
  | 'emergency'
  | 'emergencyPressed'
  | 'emergencyBackground';

export type TypeRole =
  'display' | 'readingNumeral' | 'title' | 'heading' | 'bodyLarge' | 'body' | 'label' | 'button';

type Shared = {
  space: { xs: number; sm: number; md: number; lg: number; xl: number; xxl: number; xxxl: number };
  radius: { control: number; card: number; sheet: number; pill: number; none: 0 };
  elevation: { flat: ViewStyle; raised: ViewStyle; floating: ViewStyle };
  motion: { quick: number; standard: number; easing: EasingFunction };
  touchTarget: number;
  iconSize: number;
  iconSizeSmall: number;
  checkboxSize: number;
  logoSize: number;
  pressedOpacity: number;
  primaryButtonHeight: number;
  emergencyButtonHeight: number;
  chartHeight: number;
  railWidth: number;
  breakpoint: { medium: number; wide: number; contentMaxWidth: number; wideMaxWidth: number };
};

export type TokenSet = Shared & {
  color: Record<ColorRole, string>;
  typeByLanguage: Record<Language, Record<TypeRole, TextStyle>>;
};

export type Tokens = Shared & {
  color: Record<ColorRole, string>;
  type: Record<TypeRole, TextStyle>;
};

function textStyle(fontFamily: string, fontSize: number, lineHeightRatio: number): TextStyle {
  return { fontFamily, fontSize, lineHeight: Math.ceil(fontSize * lineHeightRatio) };
}

const readex = {
  regular: 'ReadexPro-Regular',
  medium: 'ReadexPro-Medium',
  semiBold: 'ReadexPro-SemiBold',
  bold: 'ReadexPro-Bold',
};

function typeScale(): Record<TypeRole, TextStyle> {
  return {
    display: textStyle(readex.semiBold, 104, 1.1),
    readingNumeral: textStyle(readex.semiBold, 72, 1.15),
    title: textStyle(readex.bold, 30, 1.35),
    heading: textStyle(readex.semiBold, 22, 1.4),
    bodyLarge: textStyle(readex.regular, 20, 1.55),
    body: textStyle(readex.regular, 18, 1.55),
    label: textStyle(readex.medium, 16, 1.45),
    button: textStyle(readex.semiBold, 18, 1.35),
  };
}

export const light = {
  color: {
    paper: '#FAF4EC',
    surface: '#FFFFFF',
    sunken: '#F3EBE1',
    ink: '#1D2B4C',
    inkMuted: '#59627A',
    primary: '#1D2B4C',
    primaryPressed: '#101A30',
    onPrimary: '#FFFFFF',
    accent: '#F2876E',
    accentSoft: '#FDEDE7',
    accentInk: '#B84C33',
    nowMark: '#B84C33',
    nowSoft: '#FDEDE7',
    outline: '#857A6B',
    divider: '#ECE3D8',
    focus: '#1D2B4C',
    chartBar: '#6E7B9C',
    rail: '#1D2B4C',
    onRail: '#FFFFFF',
    onRailMuted: '#C9D0E2',
    statusWithin: '#17784A',
    statusWithinSoft: '#E5F3EA',
    statusAbove: '#8F4B00',
    statusAboveSoft: '#FFF1E1',
    statusBelow: '#24507F',
    statusBelowSoft: '#E6EEF7',
    statusSevere: '#B42318',
    statusSevereSoft: '#FDECEA',
    onStatusSevere: '#FFFFFF',
    destructive: '#B42318',
    emergency: '#B42318',
    emergencyPressed: '#8E1B12',
    emergencyBackground: '#FFFFFF',
  },
  typeByLanguage: { ar: typeScale(), en: typeScale() },
  space: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48, xxxl: 64 },
  radius: { control: 18, card: 28, sheet: 28, pill: 999, none: 0 },
  elevation: {
    flat: {},
    raised: {
      boxShadow: '0 2px 0 rgba(29, 43, 76, 0.04), 0 18px 40px -24px rgba(29, 43, 76, 0.28)',
    },
    floating: {
      boxShadow: '0 4px 8px rgba(29, 43, 76, 0.16), 0 12px 28px -8px rgba(29, 43, 76, 0.36)',
    },
  },
  motion: { quick: 150, standard: 250, easing: Easing.out(Easing.cubic) },
  touchTarget: Platform.select({ ios: 44, default: 48 }),
  iconSize: 24,
  iconSizeSmall: 18,
  checkboxSize: 28,
  logoSize: 36,
  pressedOpacity: 0.85,
  primaryButtonHeight: 56,
  emergencyButtonHeight: 72,
  chartHeight: 200,
  railWidth: 280,
  breakpoint: { medium: 600, wide: 1000, contentMaxWidth: 720, wideMaxWidth: 1180 },
} satisfies TokenSet;

export const tokenSets = { light } as const;

export function resolveTokens(set: TokenSet, language: Language, reduceMotion: boolean): Tokens {
  const { typeByLanguage, motion, ...rest } = set;
  return {
    ...rest,
    type: typeByLanguage[language],
    motion: reduceMotion ? { ...motion, quick: 0, standard: 0 } : motion,
  };
}
