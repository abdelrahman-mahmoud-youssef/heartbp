import { Platform, type ViewStyle } from 'react-native';

// Phone numbers, codes and readings keep their left-to-right order inside Arabic sentences.
export function isolateLtr(text: string): string {
  return `⁦${text}⁩`;
}

// Yoga lays out by `direction`; react-native-web drops it and turns `writingDirection` into CSS direction.
export const ltrLayout: ViewStyle = Platform.select({
  web: { writingDirection: 'ltr' } as ViewStyle,
  default: { direction: 'ltr' },
});
