import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Linking } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ErrorBoundary } from '@/app/_layout';
import i18n from '@/core/i18n/i18n';

import { fakeStorage } from '../../../test/fakes/kv-store';

jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
  Stack: Object.assign(() => null, { Screen: () => null, Protected: () => null }),
}));
jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'ar', regionCode: 'EG' }],
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

beforeEach(() => {
  fakeStorage.reset();
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});

afterEach(() => jest.restoreAllMocks());

test.each(['ar', 'en'])(
  'in %s, the root error screen dials the ambulance instead of navigating',
  async (language) => {
    await i18n.changeLanguage(language);
    await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <ErrorBoundary error={new Error('boom')} retry={async () => undefined} />
      </SafeAreaProvider>,
    );

    await fireEvent.press(screen.getByTestId('emergency-bar'));

    expect(Linking.openURL).toHaveBeenCalledWith('tel:123');
    expect(router.push).not.toHaveBeenCalled();
    expect(screen.queryByText('boom')).toBeNull();
  },
);
