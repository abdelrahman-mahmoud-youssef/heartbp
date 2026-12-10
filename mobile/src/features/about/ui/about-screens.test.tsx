import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import ar from '@/core/i18n/ar.json';
import en from '@/core/i18n/en.json';

import { renderApp } from '../../../../test/render-app';
import { expectAccessible } from '../../../../test/screen-checks';
import licenses from '../data/licenses.json';
import { AboutScreen } from './about-screen';
import { PrivacyScreen } from './privacy-screen';

jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
}));
jest.mock('expo-application', () => ({
  nativeApplicationVersion: '1.0.0',
  nativeBuildVersion: '7',
}));
jest.mock('expo-updates', () => ({ isEmbeddedLaunch: true, updateId: null }));

test.each([
  ['ar', ar, 'النسخة 1.0.0 (بيلد 7)'],
  ['en', en, 'Version 1.0.0 (build 7)'],
] as const)(
  'About in %s shows the version, the disclaimer and the data notices',
  async (language, text, version) => {
    await renderApp(<AboutScreen />, { language });

    expect(screen.getByText(version)).toBeOnTheScreen();
    expect(screen.getByText(text.clinical.about.disclaimer)).toBeOnTheScreen();
    expect(screen.getByText(text.about.hospitalsData)).toBeOnTheScreen();
    expectAccessible('about-screen');
  },
);

test('About opens the privacy policy', async () => {
  await renderApp(<AboutScreen />, { language: 'en' });

  fireEvent.press(screen.getByTestId('open-privacy'));

  expect(router.push).toHaveBeenCalledWith('/privacy');
});

test('a package shows its license text when pressed', async () => {
  const item = licenses.find((l) => l.text?.includes('Permission is hereby granted'))!;
  await renderApp(<AboutScreen />, { language: 'en' });

  expect(screen.queryByText(/Permission is hereby granted/)).toBeNull();
  fireEvent.press(screen.getByTestId(`license-${item.name}`));

  await waitFor(() => expect(screen.getByText(/Permission is hereby granted/)).toBeOnTheScreen());
});

test.each([
  ['ar', ar],
  ['en', en],
] as const)(
  'the privacy policy in %s shows every section and the draft notice',
  async (language, text) => {
    await renderApp(<PrivacyScreen />, { language });

    expect(screen.getByText(text.privacy.draft)).toBeOnTheScreen();
    for (const key of [
      'collect',
      'device',
      'server',
      'location',
      'contacts',
      'notifications',
      'sharing',
      'delete',
      'changes',
    ] as const) {
      expect(screen.getByText(text.privacy[`${key}Title`])).toBeOnTheScreen();
      expect(screen.getByText(text.privacy[`${key}Body`])).toBeOnTheScreen();
    }
    expectAccessible('privacy-screen');
  },
);
