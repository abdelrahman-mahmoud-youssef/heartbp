import { screen } from '@testing-library/react-native';

import ar from '@/core/i18n/ar.json';
import en from '@/core/i18n/en.json';

import { renderApp } from '../../../../test/render-app';
import { expectAccessible } from '../../../../test/screen-checks';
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
    expectAccessible('about-screen', { back: true });
  },
);

test.each([
  ['ar', ar],
  ['en', en],
] as const)(
  'the privacy policy in %s shows every section as one numbered document',
  async (language, text) => {
    await renderApp(<PrivacyScreen />, { language });

    const keys = [
      'collect',
      'device',
      'server',
      'location',
      'contacts',
      'notifications',
      'sharing',
      'mcp',
      'assistant',
      'delete',
      'changes',
    ] as const;
    for (const [index, key] of keys.entries()) {
      expect(screen.getByText(`${index + 1}. ${text.privacy[`${key}Title`]}`)).toBeOnTheScreen();
      expect(screen.getByText(text.privacy[`${key}Body`])).toBeOnTheScreen();
    }
    expectAccessible('privacy-screen', { back: true });
  },
);
