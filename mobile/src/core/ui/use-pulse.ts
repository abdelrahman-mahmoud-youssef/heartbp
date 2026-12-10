import { useEffect, useState } from 'react';
import { Animated } from 'react-native';

import { useTokens } from '@/core/theme/theme-provider';

// Two soft pulses when a screen opens, then still: motion that starts on its own must stop within
// 5 seconds (WCAG 2.2.2), and there is none with reduced motion.
export function usePulse() {
  const tokens = useTokens();
  const [pulse] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (tokens.motion.standard === 0) return;
    const once = Animated.sequence([
      Animated.timing(pulse, {
        toValue: 1,
        duration: tokens.motion.standard * 2,
        useNativeDriver: false,
      }),
      Animated.timing(pulse, {
        toValue: 0,
        duration: tokens.motion.standard * 2,
        useNativeDriver: false,
      }),
    ]);
    const run = Animated.sequence([once, once]);
    run.start();
    return () => run.stop();
  }, [pulse, tokens.motion.standard]);
  return pulse;
}
