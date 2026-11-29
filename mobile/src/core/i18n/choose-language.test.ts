import { fakeStorage } from '../../../test/fakes/kv-store';
import { chooseLanguage } from './choose-language';
import type { DirectionDeps } from './direction';
import i18n from './i18n';
import { startupLanguage, storedLanguage } from './language-setting';

jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'ar', regionCode: 'EG' }],
}));

function direction(isRTL: boolean) {
  const reload = jest.fn(async () => undefined);
  const deps: DirectionDeps = {
    i18nManager: { isRTL, allowRTL: jest.fn(), forceRTL: jest.fn() },
    storage: {
      getItemSync: (key) => fakeStorage.items.get(key) ?? null,
      setItemSync: (key, value) => void fakeStorage.items.set(key, value),
      removeItemSync: (key) => fakeStorage.items.delete(key),
    },
    reload,
  };
  return { deps, reload };
}

beforeEach(async () => {
  fakeStorage.reset();
  await i18n.changeLanguage('ar');
});

test('choosing English stores it, sets the direction and reloads once', () => {
  const { deps, reload } = direction(true);

  expect(chooseLanguage('en', { direction: deps })).toBe('reloading');

  expect(storedLanguage()).toBe('en');
  expect(i18n.language).toBe('en');
  expect(deps.i18nManager.forceRTL).toHaveBeenCalledWith(false);
  expect(reload).toHaveBeenCalledTimes(1);
});

test('when the layout already matches, nothing reloads', () => {
  const { deps, reload } = direction(true);

  expect(chooseLanguage('ar', { direction: deps })).toBe('applied');
  expect(reload).not.toHaveBeenCalled();
});

test('a stored choice wins over the device language at startup', () => {
  expect(startupLanguage([{ languageCode: 'ar' }])).toBe('ar');
  fakeStorage.items.set('heartbp.language', 'en');
  expect(startupLanguage([{ languageCode: 'ar' }])).toBe('en');
});

test('an unknown stored value is ignored', () => {
  fakeStorage.items.set('heartbp.language', 'fr');
  expect(storedLanguage()).toBeNull();
});
