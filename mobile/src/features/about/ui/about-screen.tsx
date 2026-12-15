import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import * as Updates from 'expo-updates';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Card } from '@/core/ui/card';
import { ListRow } from '@/core/ui/list-row';
import { PageHeader } from '@/core/ui/page-header';
import { Screen } from '@/core/ui/screen';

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
  const updateId = Updates.isEmbeddedLaunch ? null : Updates.updateId;

  return (
    <Screen back testID="about-screen">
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
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
    muted: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
    group: { gap: 0, paddingVertical: tokens.space.sm },
  });
