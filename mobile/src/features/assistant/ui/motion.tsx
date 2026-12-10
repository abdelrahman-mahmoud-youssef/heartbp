import { useEffect, useState, type ReactNode } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

const LETTERS_PER_FRAME = 2;

export function Appear({ children, animate }: { children: ReactNode; animate: boolean }) {
  const tokens = useTokens();
  const instant = !animate || tokens.motion.standard === 0;
  const [shown] = useState(() => new Animated.Value(instant ? 1 : 0));
  useEffect(() => {
    if (instant) return;
    Animated.timing(shown, {
      toValue: 1,
      duration: tokens.motion.standard,
      easing: tokens.motion.easing,
      useNativeDriver: false,
    }).start();
  }, [instant, shown, tokens.motion]);
  const translateY = shown.interpolate({ inputRange: [0, 1], outputRange: [tokens.space.md, 0] });
  const scale = shown.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] });
  return (
    <Animated.View style={{ opacity: shown, transform: [{ translateY }, { scale }] }}>
      {children}
    </Animated.View>
  );
}

export function TypingDots({ label }: { label: string }) {
  const tokens = useTokens();
  const styles = useThemedStyles(makeStyles);
  const [phase] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (tokens.motion.standard === 0) return;
    const loop = Animated.loop(
      Animated.timing(phase, {
        toValue: 3,
        duration: tokens.motion.standard * 5,
        useNativeDriver: false,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [phase, tokens.motion.standard]);
  return (
    <View
      accessible
      accessibilityLabel={label}
      accessibilityLiveRegion="polite"
      style={styles.dots}
      testID="assistant-typing"
    >
      {[0, 1, 2].map((i) => {
        const range = { inputRange: [i, i + 0.5, i + 1], extrapolate: 'clamp' as const };
        return (
          <Animated.View
            key={i}
            style={[
              styles.dot,
              {
                opacity: phase.interpolate({ ...range, outputRange: [0.35, 1, 0.35] }),
                transform: [
                  {
                    translateY: phase.interpolate({
                      ...range,
                      outputRange: [0, -tokens.space.xs, 0],
                    }),
                  },
                ],
              },
            ]}
          />
        );
      })}
    </View>
  );
}

// A reply that arrives sentence by sentence is revealed letter by letter, so it reads as typing.
export function useTypewriter(text: string, streaming: boolean): string {
  const tokens = useTokens();
  const [typing] = useState(streaming && tokens.motion.standard > 0);
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (!typing || shown >= text.length) return;
    const frame = requestAnimationFrame(() =>
      setShown((n) => Math.min(text.length, n + LETTERS_PER_FRAME)),
    );
    return () => cancelAnimationFrame(frame);
  }, [typing, shown, text.length]);
  return typing ? text.slice(0, shown) : text;
}

export function ListeningPulse({ children }: { children: ReactNode }) {
  const tokens = useTokens();
  const [pulse] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (tokens.motion.standard === 0) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: tokens.motion.standard * 3,
          useNativeDriver: false,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: tokens.motion.standard * 3,
          useNativeDriver: false,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, tokens.motion.standard]);
  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] });
  return <Animated.View style={{ transform: [{ scale }] }}>{children}</Animated.View>;
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    dots: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: tokens.space.xs,
      minHeight: tokens.space.lg,
    },
    dot: {
      width: tokens.space.sm,
      height: tokens.space.sm,
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.inkMuted,
    },
  });
