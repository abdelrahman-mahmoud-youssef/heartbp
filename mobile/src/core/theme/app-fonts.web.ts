import { useFonts } from 'expo-font';

import alexandriaBold from '../../../assets/fonts/Alexandria-Bold.ttf';
import alexandriaSemiBold from '../../../assets/fonts/Alexandria-SemiBold.ttf';
import notoSansMedium from '../../../assets/fonts/NotoSans-Medium.ttf';
import notoSansRegular from '../../../assets/fonts/NotoSans-Regular.ttf';
import notoSansSemiBold from '../../../assets/fonts/NotoSans-SemiBold.ttf';
import arabicMedium from '../../../assets/fonts/NotoSansArabic-Medium.ttf';
import arabicRegular from '../../../assets/fonts/NotoSansArabic-Regular.ttf';
import arabicSemiBold from '../../../assets/fonts/NotoSansArabic-SemiBold.ttf';

// The expo-font config plugin embeds fonts only in native builds; a browser loads them here,
// under the same family names the tokens use.
export function useAppFonts(): boolean {
  const [loaded, error] = useFonts({
    'Alexandria-Bold': alexandriaBold,
    'Alexandria-SemiBold': alexandriaSemiBold,
    'NotoSans-Regular': notoSansRegular,
    'NotoSans-Medium': notoSansMedium,
    'NotoSans-SemiBold': notoSansSemiBold,
    'NotoSansArabic-Regular': arabicRegular,
    'NotoSansArabic-Medium': arabicMedium,
    'NotoSansArabic-SemiBold': arabicSemiBold,
  });
  return loaded || error != null;
}
