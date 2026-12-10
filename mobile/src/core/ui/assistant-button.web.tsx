import { router, usePathname } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { Icon } from './icon';
import type { Interaction } from './interaction';

// The corner opposite the emergency button: bottom right in Arabic, bottom left in English. Set explicitly,
// because react-native-web does not mirror start and end on absolute positions.
export function AssistantButton() {
  const { t, i18n } = useTranslation();
  const tokens = useTokens();
  const styles = useThemedStyles(makeStyles);
  if (usePathname() === '/assistant') return null;
  return (
    <View
      pointerEvents="box-none"
      style={[styles.anchor, i18n.dir() === 'rtl' ? styles.right : styles.left]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityHint={t('assistant.buttonHint')}
        onPress={() => router.push('/assistant')}
        testID="assistant-button"
        style={styles.target}
      >
        {({ pressed, hovered }: Interaction) => (
          <>
            <View style={[styles.circle, (hovered || pressed) && styles.active]}>
              <Icon name="chatbubbles" color={tokens.color.onPrimary} />
            </View>
            <Text style={styles.label}>{t('assistant.buttonLabel')}</Text>
          </>
        )}
      </Pressable>
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    anchor: { position: 'absolute', bottom: tokens.space.lg },
    left: { left: tokens.space.lg },
    right: { right: tokens.space.lg },
    target: { alignItems: 'center', gap: tokens.space.xs, padding: tokens.space.xs },
    circle: {
      width: tokens.emergencyButtonHeight,
      height: tokens.emergencyButtonHeight,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.primary,
      ...tokens.elevation.raised,
    },
    active: { backgroundColor: tokens.color.primaryPressed },
    label: {
      ...tokens.type.label,
      fontFamily: tokens.type.button.fontFamily,
      color: tokens.color.ink,
      textAlign: 'center',
    },
  });
