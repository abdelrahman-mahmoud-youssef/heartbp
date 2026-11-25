import { render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import i18n from '@/core/i18n/i18n';
import type { Language } from '@/core/i18n/language';
import { ThemeProvider } from '@/core/theme/theme-provider';

const safeAreaMetrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

export async function renderApp(ui: ReactElement, { language }: { language: Language }) {
  await i18n.changeLanguage(language);
  return render(
    <SafeAreaProvider initialMetrics={safeAreaMetrics}>
      <ThemeProvider language={language}>{ui}</ThemeProvider>
    </SafeAreaProvider>,
  );
}
