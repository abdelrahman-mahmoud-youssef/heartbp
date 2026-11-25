import { applyLayoutDirection, type DirectionDeps } from './direction';

function fakeDeps(isRTL: boolean, stored: Iterable<[string, string]> = []) {
  const store = new Map<string, string>(stored);
  const reload = jest.fn(() => Promise.resolve());
  const i18nManager = { isRTL, allowRTL: jest.fn(), forceRTL: jest.fn() };
  const storage = {
    getItemSync: (key: string) => store.get(key) ?? null,
    setItemSync: (key: string, value: string) => void store.set(key, value),
    removeItemSync: (key: string) => store.delete(key),
  };
  const deps: DirectionDeps = { i18nManager, storage, reload };
  return { deps, reload, i18nManager, store };
}

test('an Arabic device needs no reload for Arabic', () => {
  const { deps, reload, i18nManager } = fakeDeps(true);

  expect(applyLayoutDirection('ar', deps)).toBe('applied');
  expect(reload).not.toHaveBeenCalled();
  expect(i18nManager.allowRTL).toHaveBeenCalledWith(true);
  expect(i18nManager.forceRTL).toHaveBeenCalledWith(true);
});

test('an English device needs no reload for English', () => {
  const { deps, reload, i18nManager } = fakeDeps(false);

  expect(applyLayoutDirection('en', deps)).toBe('applied');
  expect(reload).not.toHaveBeenCalled();
  expect(i18nManager.forceRTL).toHaveBeenCalledWith(false);
});

test('Arabic on an LTR device reloads exactly once', () => {
  const { deps, reload } = fakeDeps(false);

  expect(applyLayoutDirection('ar', deps)).toBe('reloading');
  expect(applyLayoutDirection('ar', deps)).toBe('mismatchAfterReload');
  expect(reload).toHaveBeenCalledTimes(1);
});

test('English on an RTL device turns RTL off and reloads once', () => {
  const { deps, reload, i18nManager } = fakeDeps(true);

  expect(applyLayoutDirection('en', deps)).toBe('reloading');
  expect(i18nManager.allowRTL).toHaveBeenCalledWith(false);
  expect(i18nManager.forceRTL).toHaveBeenCalledWith(false);
  expect(reload).toHaveBeenCalledTimes(1);
});

test('a failed reload clears the marker so the next launch tries again', async () => {
  const { deps, store } = fakeDeps(false);
  deps.reload = () => Promise.reject(new Error('reload failed'));

  expect(applyLayoutDirection('ar', deps)).toBe('reloading');
  await Promise.resolve();
  await Promise.resolve();

  expect(store.size).toBe(0);
});

test('a direction that took effect clears the reload marker', () => {
  const first = fakeDeps(false);
  applyLayoutDirection('ar', first.deps);

  const afterReload = fakeDeps(true, first.store);
  expect(applyLayoutDirection('ar', afterReload.deps)).toBe('applied');
  expect(afterReload.store.size).toBe(0);
});
