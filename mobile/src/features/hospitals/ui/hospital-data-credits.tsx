import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet, Text } from 'react-native';

import { formatDate } from '@/core/i18n/format';
import { toLanguage } from '@/core/i18n/language';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Card } from '@/core/ui/card';
import { SecondaryButton } from '@/core/ui/secondary-button';
import { localDateOf } from '@/features/medications/domain/local-time';

import { hospitalExtract } from '../data/hospital-data';
import { shareHospitalData } from '../data/share-hospital-data';

const COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';

// The hospital list is an ODbL extract: it must credit its source and offer the data itself.
export function HospitalDataCredits() {
  const { t, i18n } = useTranslation();
  const language = toLanguage(i18n.language);
  const styles = useThemedStyles(makeStyles);
  return (
    <Card testID="hospital-data-credits">
      <Text accessibilityRole="header" style={styles.heading}>
        {t('hospitals.aboutTitle')}
      </Text>
      <Text style={styles.body}>
        {t('hospitals.aboutBody', {
          date: formatDate(localDateOf(new Date(hospitalExtract.generatedAt)), language),
        })}
      </Text>
      <SecondaryButton
        label={t('hospitals.shareData')}
        icon="share-outline"
        onPress={() => void shareHospitalData(t('hospitals.shareTitle')).catch(() => undefined)}
        testID="share-hospital-data"
      />
      <SecondaryButton
        label={t('hospitals.openCopyright')}
        icon="open-outline"
        onPress={() => void Linking.openURL(COPYRIGHT_URL).catch(() => undefined)}
        testID="open-osm-copyright"
      />
    </Card>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
  });
