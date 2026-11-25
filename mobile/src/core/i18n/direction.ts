import type { I18nManager } from 'react-native';

import type { Language } from './language';

export type DirectionDeps = {
  i18nManager: Pick<typeof I18nManager, 'isRTL' | 'allowRTL' | 'forceRTL'>;
  storage: {
    getItemSync(key: string): string | null;
    setItemSync(key: string, value: string): void;
    removeItemSync(key: string): unknown;
  };
  reload: () => Promise<void>;
};

const RELOADED_FOR = 'layoutDirection.reloadedFor';

// isRTL only changes after a reload, so a mismatch reloads once per language and never loops.
export function applyLayoutDirection(
  language: Language,
  deps: DirectionDeps,
): 'applied' | 'reloading' | 'mismatchAfterReload' {
  const rtl = language === 'ar';
  deps.i18nManager.allowRTL(rtl);
  deps.i18nManager.forceRTL(rtl);

  if (deps.i18nManager.isRTL === rtl) {
    deps.storage.removeItemSync(RELOADED_FOR);
    return 'applied';
  }
  if (deps.storage.getItemSync(RELOADED_FOR) === language) {
    return 'mismatchAfterReload';
  }
  deps.storage.setItemSync(RELOADED_FOR, language);
  deps.reload().catch(() => deps.storage.removeItemSync(RELOADED_FOR));
  return 'reloading';
}
