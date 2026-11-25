import { useReduceMotion } from '@/core/theme/reduce-motion';

export function useStackScreenOptions() {
  const reduceMotion = useReduceMotion();
  return { headerShown: false, animation: reduceMotion ? 'none' : 'default' } as const;
}
