import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import * as Updates from 'expo-updates';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Card } from '@/core/ui/card';
import { ListRow } from '@/core/ui/list-row';
import { PageHeader } from '@/core/ui/page-header';
import { Screen } from '@/core/ui/screen';

import licenses from '../data/licenses.json';

function useVersionLine(): string {
  const { t } = useTranslation();
  const version = Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? '';
  const build = Application.nativeBuildVersion;
  return build == null
    ? t('about.versionOnly', { version })
    : t('about.version', { version, build });
}

export function AboutScreen() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const version = useVersionLine();
  const [open, setOpen] = useState<string>();
  const updateId = Updates.isEmbeddedLaunch ? null : Updates.updateId;

  return (
    <Screen testID="about-screen">
      <PageHeader title={t('about.title')} subtitle={version} />
      {updateId != null && (
        <Text style={styles.muted}>{t('about.update', { id: updateId.slice(0, 8) })}</Text>
      )}
      <Card>
        <Text style={styles.body}>{t('clinical.about.disclaimer')}</Text>
        <Text style={styles.body}>{t('clinical.about.guidelines')}</Text>
      </Card>
      <Card style={styles.group}>
        <ListRow
          title={t('about.privacy')}
          icon="shield-checkmark-outline"
          onPress={() => router.push('/privacy')}
          testID="open-privacy"
        />
      </Card>
      <Card>
        <Text accessibilityRole="header" style={styles.heading}>
          {t('about.dataTitle')}
        </Text>
        <Text style={styles.body}>{t('about.hospitalsData')}</Text>
        <Text style={styles.body}>{t('about.mapData')}</Text>
      </Card>
      <Card style={styles.group}>
        <Text accessibilityRole="header" style={[styles.heading, styles.inset]}>
          {t('about.licensesTitle')}
        </Text>
        <Text style={[styles.muted, styles.inset]}>{t('about.licensesIntro')}</Text>
        {licenses.map((item) => (
          <ListRow
            key={item.name}
            title={`${item.name} ${item.version}`}
            subtitle={t('about.license', { license: item.license })}
            selected={open === item.name}
            testID={`license-${item.name}`}
            onPress={
              item.text == null
                ? undefined
                : () => setOpen((current) => (current === item.name ? undefined : item.name))
            }
          >
            {open === item.name && <Text style={styles.license}>{item.text}</Text>}
          </ListRow>
        ))}
      </Card>
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
    muted: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    license: {
      ...tokens.type.label,
      color: tokens.color.inkMuted,
      textAlign: 'left',
      writingDirection: 'ltr',
    },
    group: { gap: 0, paddingVertical: tokens.space.sm },
    inset: { paddingHorizontal: tokens.space.md },
  });
