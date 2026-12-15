import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';

import { formatDate } from '@/core/i18n/format';
import { toLanguage } from '@/core/i18n/language';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Card } from '@/core/ui/card';
import { Notice } from '@/core/ui/notice';
import { PageHeader } from '@/core/ui/page-header';
import { Screen } from '@/core/ui/screen';

const UPDATED = '2026-12-10';

function useSections() {
  const { t } = useTranslation();
  return [
    [t('privacy.collectTitle'), t('privacy.collectBody')],
    [t('privacy.deviceTitle'), t('privacy.deviceBody')],
    [t('privacy.serverTitle'), t('privacy.serverBody')],
    [t('privacy.locationTitle'), t('privacy.locationBody')],
    [t('privacy.contactsTitle'), t('privacy.contactsBody')],
    [t('privacy.notificationsTitle'), t('privacy.notificationsBody')],
    [t('privacy.sharingTitle'), t('privacy.sharingBody')],
    [t('privacy.mcpTitle'), t('privacy.mcpBody')],
    [t('privacy.assistantTitle'), t('privacy.assistantBody')],
    [t('privacy.deleteTitle'), t('privacy.deleteBody')],
    [t('privacy.changesTitle'), t('privacy.changesBody')],
  ] as const;
}

export function PrivacyScreen() {
  const { t, i18n } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const sections = useSections();
  return (
    <Screen back testID="privacy-screen">
      <PageHeader
        title={t('privacy.title')}
        subtitle={t('privacy.updated', { date: formatDate(UPDATED, toLanguage(i18n.language)) })}
      />
      <Notice text={t('privacy.draft')} />
      <Text style={styles.body}>{t('privacy.intro')}</Text>
      {sections.map(([title, body]) => (
        <Card key={title}>
          <Text accessibilityRole="header" style={styles.heading}>
            {title}
          </Text>
          <Text style={styles.body}>{body}</Text>
        </Card>
      ))}
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
  });
