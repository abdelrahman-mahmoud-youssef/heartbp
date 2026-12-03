import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { AppDatabase } from '@/core/db/open-database';
import { newId } from '@/core/db/ids';
import { isolateLtr } from '@/core/i18n/isolate';
import { useServices } from '@/core/providers';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { EmergencyCallButton } from '@/core/ui/emergency-call-button';
import { Icon } from '@/core/ui/icon';

import { ContactsRepository } from '../data/contacts-repository';
import { dialUrl } from '../domain/emergency-numbers';
import { useEmergencyCall } from './use-emergency-call';

// The browser has no SMS composer, address book or location to share; calling still works through tel: links.
export function EmergencyScreen() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const { database } = useServices();
  const { emergency, call } = useEmergencyCall();
  const number = emergency.number;

  return (
    <SafeAreaView style={styles.safeArea} testID="emergency-screen">
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={styles.title}>
          {t('clinical.emergency.title')}
        </Text>
        <EmergencyCallButton
          label={
            number == null
              ? t('clinical.emergency.callNoNumber')
              : t('clinical.emergency.call', { number: isolateLtr(number) })
          }
          onPress={call}
          testID="call-ambulance"
        />
        <Text style={styles.body}>
          {number == null
            ? t('clinical.emergency.noNumber')
            : t('clinical.emergency.numberHint', { number: isolateLtr(number) })}
        </Text>
        {database.status === 'ready' && <Contacts db={database.db} />}
        <Text style={styles.body} testID="phone-only">
          {t('clinical.emergency.phoneAppOnly')}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/nearest-hospitals')}
          testID="open-hospitals"
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
        >
          <Icon name="medical" color={styles.actionLabel.color} />
          <Text style={styles.actionLabel}>{t('hospitals.open')}</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function Contacts({ db }: { db: AppDatabase }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const repository = useMemo(() => new ContactsRepository(db, newId, () => new Date()), [db]);
  const { data: contacts } = useLiveQuery(repository.listQuery());

  if (contacts.length === 0) {
    return <Text style={styles.body}>{t('clinical.emergency.noContacts')}</Text>;
  }
  return (
    <View style={styles.contacts}>
      <Text accessibilityRole="header" style={styles.heading}>
        {t('clinical.emergency.contactsTitle')}
      </Text>
      {contacts.map((contact) => (
        <Pressable
          key={contact.id}
          accessibilityRole="link"
          accessibilityLabel={t('clinical.emergency.callContact', {
            name: contact.name,
            number: contact.phoneE164,
          })}
          onPress={() => void Linking.openURL(dialUrl(contact.phoneE164)).catch(() => undefined)}
          testID={`call-contact-${contact.id}`}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
        >
          <Icon name="call" color={styles.actionLabel.color} />
          <Text style={styles.actionLabel}>
            {t('clinical.emergency.callContact', {
              name: contact.name,
              number: isolateLtr(contact.phoneE164),
            })}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: tokens.color.emergencyBackground },
    content: {
      flexGrow: 1,
      gap: tokens.space.lg,
      paddingHorizontal: tokens.space.md,
      paddingVertical: tokens.space.xl,
    },
    title: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'auto' },
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
    contacts: { gap: tokens.space.sm },
    action: {
      minHeight: tokens.primaryButtonHeight,
      alignSelf: 'stretch',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: tokens.space.sm,
      paddingHorizontal: tokens.space.lg,
      paddingVertical: tokens.space.sm,
      borderWidth: 2,
      borderColor: tokens.color.emergency,
      borderRadius: tokens.radius.control,
      backgroundColor: tokens.color.emergencyBackground,
    },
    actionLabel: {
      ...tokens.type.button,
      color: tokens.color.ink,
      textAlign: 'center',
      flexShrink: 1,
    },
    pressed: { opacity: tokens.pressedOpacity },
  });
