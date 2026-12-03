import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { Icon } from './icon';
import type { Interaction } from './interaction';
import { useInSideNav } from './layout';

export function PageHeader({
  title,
  subtitle,
  settings = false,
  children,
}: {
  title: string;
  subtitle?: string;
  settings?: boolean;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const inSideNav = useInSideNav();
  return (
    <View style={styles.header}>
      <View style={styles.top}>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        {settings && !inSideNav && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('tabs.settings')}
            onPress={() => router.navigate('/settings')}
            testID="open-settings"
            style={({ pressed, hovered }: Interaction) => [
              styles.settings,
              (hovered || pressed) && styles.settingsActive,
            ]}
          >
            <Icon name="settings-outline" color={styles.settingsText.color} />
            <Text style={styles.settingsText}>{t('tabs.settings')}</Text>
          </Pressable>
        )}
      </View>
      {subtitle != null && <Text style={styles.subtitle}>{subtitle}</Text>}
      {children}
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    header: { gap: tokens.space.sm },
    top: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: tokens.space.sm,
    },
    title: { ...tokens.type.title, color: tokens.color.ink, flexShrink: 1, textAlign: 'auto' },
    subtitle: { ...tokens.type.body, color: tokens.color.inkMuted, textAlign: 'auto' },
    settings: {
      minHeight: tokens.touchTarget,
      flexDirection: 'row',
      alignItems: 'center',
      gap: tokens.space.xs,
      paddingHorizontal: tokens.space.md,
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.surface,
      ...tokens.elevation.raised,
    },
    settingsActive: { backgroundColor: tokens.color.accentSoft },
    settingsText: { ...tokens.type.label, color: tokens.color.ink },
  });
