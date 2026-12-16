import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { formatDate, formatNumber } from '@/core/i18n/format';
import { toLanguage } from '@/core/i18n/language';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Card } from '@/core/ui/card';
import { PageHeader } from '@/core/ui/page-header';
import { Screen } from '@/core/ui/screen';

const UPDATED = '2026-12-16';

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
  const language = toLanguage(i18n.language);
  return (
    <Screen back testID="privacy-screen">
      <PageHeader
        title={t('privacy.title')}
        subtitle={t('privacy.updated', { date: formatDate(UPDATED, language) })}
      />
      <Text style={styles.intro}>{t('privacy.intro')}</Text>
      <Card style={styles.document}>
        {sections.map(([title, body], index) => (
          <View key={title} style={[styles.section, index > 0 && styles.divided]}>
            <Text accessibilityRole="header" style={styles.heading}>
              {formatNumber(index + 1, language)}. {title}
            </Text>
            <Text style={styles.body}>{body}</Text>
          </View>
        ))}
      </Card>
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    intro: { ...tokens.type.bodyLarge, color: tokens.color.ink, textAlign: 'auto' },
    document: { gap: 0, paddingVertical: tokens.space.sm },
    section: { gap: tokens.space.sm, paddingVertical: tokens.space.lg },
    divided: { borderTopWidth: 1, borderTopColor: tokens.color.divider },
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
  });
