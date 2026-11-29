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
  | 'ink'
  | 'inkMuted'
  | 'primary'
  | 'onPrimary'
  | 'nowMark'
  | 'nowSoft'
  | 'outline'
  | 'statusWithin'
  | 'statusAbove'
  | 'statusBelow'
  | 'statusSevere'
  | 'onStatusSevere'
  | 'destructive'
  | 'emergency'
  | 'emergencyBackground';

export type TypeRole =
  'readingNumeral' | 'title' | 'heading' | 'bodyLarge' | 'body' | 'label' | 'button';

type Shared = {
  space: { xs: number; sm: number; md: number; lg: number; xl: number; xxl: number };
  radius: { control: number; sheet: number; none: 0 };
  elevation: { flat: ViewStyle; raised: ViewStyle };
  motion: { quick: number; standard: number; easing: EasingFunction };
  touchTarget: number;
  iconSize: number;
  pressedOpacity: number;
  primaryButtonHeight: number;
  emergencyButtonHeight: number;
  chartHeight: number;
  breakpoint: { medium: number; contentMaxWidth: number };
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

function typeScale(body: {
  regular: string;
  medium: string;
  semiBold: string;
}): Record<TypeRole, TextStyle> {
  return {
    readingNumeral: { ...textStyle(body.semiBold, 56, 1.1), fontVariant: ['tabular-nums'] },
    title: textStyle('Alexandria-Bold', 28, 1.3),
    heading: textStyle('Alexandria-SemiBold', 22, 1.35),
    bodyLarge: textStyle(body.regular, 20, 1.55),
    body: textStyle(body.regular, 18, 1.55),
    label: textStyle(body.medium, 16, 1.4),
    button: textStyle(body.semiBold, 18, 1.3),
  };
}

export const light = {
  color: {
    paper: '#F4F6F3',
    surface: '#FFFFFF',
    ink: '#15302C',
    inkMuted: '#4A5F5A',
    primary: '#1D5C52',
    onPrimary: '#FFFFFF',
    nowMark: '#94600F',
    nowSoft: '#F3E3C4',
    outline: '#7A8C87',
    statusWithin: '#2F6B3B',
    statusAbove: '#8A4B00',
    statusBelow: '#24507F',
    statusSevere: '#A8201A',
    onStatusSevere: '#FFFFFF',
    destructive: '#A8201A',
    emergency: '#B3121B',
    emergencyBackground: '#FFFFFF',
  },
  typeByLanguage: {
    ar: typeScale({
      regular: 'NotoSansArabic-Regular',
      medium: 'NotoSansArabic-Medium',
      semiBold: 'NotoSansArabic-SemiBold',
    }),
    en: typeScale({
      regular: 'NotoSans-Regular',
      medium: 'NotoSans-Medium',
      semiBold: 'NotoSans-SemiBold',
    }),
  },
  space: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 },
  radius: { control: 10, sheet: 20, none: 0 },
  elevation: {
    flat: {},
    raised: { boxShadow: '0 1px 3px rgba(21, 48, 44, 0.24)' },
  },
  motion: { quick: 150, standard: 250, easing: Easing.out(Easing.cubic) },
  touchTarget: Platform.select({ ios: 44, default: 48 }),
  iconSize: 24,
  pressedOpacity: 0.85,
  primaryButtonHeight: 56,
  emergencyButtonHeight: 72,
  chartHeight: 180,
  breakpoint: { medium: 600, contentMaxWidth: 640 },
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
