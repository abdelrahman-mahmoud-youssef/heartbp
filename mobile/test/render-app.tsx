import { render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { DataProvider, type DataServices } from '@/core/data-services';
import i18n from '@/core/i18n/i18n';
import type { Language } from '@/core/i18n/language';
import {
  ServicesProvider,
  SessionProvider,
  type Services,
  type SessionControl,
} from '@/core/providers';
import { ThemeProvider } from '@/core/theme/theme-provider';

const safeAreaMetrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

type Options = {
  language: Language;
  services?: Services;
  session?: SessionControl;
  data?: DataServices;
};

export async function renderApp(ui: ReactElement, { language, services, session, data }: Options) {
  await i18n.changeLanguage(language);
  let tree = <ThemeProvider language={language}>{ui}</ThemeProvider>;
  if (data != null) tree = <DataProvider value={data}>{tree}</DataProvider>;
  if (session != null) tree = <SessionProvider value={session}>{tree}</SessionProvider>;
  if (services != null) tree = <ServicesProvider value={services}>{tree}</ServicesProvider>;
  return render(<SafeAreaProvider initialMetrics={safeAreaMetrics}>{tree}</SafeAreaProvider>);
}
