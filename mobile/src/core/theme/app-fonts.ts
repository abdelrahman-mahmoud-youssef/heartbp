import { ReadexPro_400Regular } from '@expo-google-fonts/readex-pro/400Regular';
import { ReadexPro_500Medium } from '@expo-google-fonts/readex-pro/500Medium';
import { ReadexPro_600SemiBold } from '@expo-google-fonts/readex-pro/600SemiBold';
import { ReadexPro_700Bold } from '@expo-google-fonts/readex-pro/700Bold';
import { useFonts } from 'expo-font';

export const appFonts = {
  'ReadexPro-Regular': ReadexPro_400Regular,
  'ReadexPro-Medium': ReadexPro_500Medium,
  'ReadexPro-SemiBold': ReadexPro_600SemiBold,
  'ReadexPro-Bold': ReadexPro_700Bold,
};

export function useAppFonts(): boolean {
  const [loaded, error] = useFonts(appFonts);
  return loaded || error != null;
}
