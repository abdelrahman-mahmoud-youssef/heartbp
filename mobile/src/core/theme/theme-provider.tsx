import { createContext, useContext, useMemo, type ReactNode } from 'react';

import type { Language } from '@/core/i18n/language';

import { useReduceMotion } from './reduce-motion';
import { resolveTokens, tokenSets, type Tokens } from './tokens';

const ThemeContext = createContext<Tokens | null>(null);

export function ThemeProvider({ language, children }: { language: Language; children: ReactNode }) {
  const reduceMotion = useReduceMotion();
  const tokens = useMemo(
    () => resolveTokens(tokenSets.light, language, reduceMotion),
    [language, reduceMotion],
  );
  return <ThemeContext.Provider value={tokens}>{children}</ThemeContext.Provider>;
}

export function useTokens(): Tokens {
  const tokens = useContext(ThemeContext);
  if (tokens == null) {
    throw new Error('useTokens must be used inside ThemeProvider');
  }
  return tokens;
}

export function useThemedStyles<T>(makeStyles: (tokens: Tokens) => T): T {
  const tokens = useTokens();
  return useMemo(() => makeStyles(tokens), [makeStyles, tokens]);
}
