import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { AppDatabase } from '@/core/db/open-database';
import { newId } from '@/core/db/ids';
import { isolateLtr, ltrLayout } from '@/core/i18n/isolate';
import { useServices } from '@/core/providers';
import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { BackButton } from '@/core/ui/back-button';
import { EmergencyCallButton } from '@/core/ui/emergency-call-button';
import { Icon } from '@/core/ui/icon';
import type { Interaction } from '@/core/ui/interaction';

import { ContactsRepository } from '../data/contacts-repository';
import { dialUrl } from '../domain/emergency-numbers';
import { useEmergencyCall } from './use-emergency-call';

// The browser has no SMS composer, address book or location to share; calling still works through tel: links.
export function EmergencyScreen() {
  const { t } = useTranslation();
  const tokens = useTokens();
  const styles = useThemedStyles(makeStyles);
  const { database } = useServices();
  const { emergency, call } = useEmergencyCall();
  const number = emergency.number;

  return (
    <SafeAreaView style={styles.safeArea} testID="emergency-screen">
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <View style={styles.column}>
          <View style={styles.head}>
            <View style={styles.mark}>
              <Icon name="warning" color={tokens.color.emergency} />
            </View>
            <Text accessibilityRole="header" style={styles.title}>
              {t('clinical.emergency.title')}
            </Text>
          </View>
          <EmergencyCallButton
            label={t('clinical.emergency.call', { number: isolateLtr(number) })}
            onPress={call}
            testID="call-ambulance"
          />
          <Text style={styles.body}>
            {t('clinical.emergency.numberHint', { number: isolateLtr(number) })}
          </Text>
          {database.status === 'ready' && <Contacts db={database.db} />}
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/nearest-hospitals')}
            testID="open-hospitals"
            style={({ pressed, hovered }: Interaction) => [
              styles.action,
              (hovered || pressed) && styles.actionActive,
            ]}
          >
            <Icon name="medical-outline" color={tokens.color.ink} />
            <Text style={styles.actionLabel}>{t('hospitals.open')}</Text>
          </Pressable>
          <View style={styles.note} testID="phone-only">
            <Icon name="phone-portrait-outline" color={tokens.color.inkMuted} />
            <Text style={styles.noteText}>{t('clinical.emergency.phoneAppOnly')}</Text>
          </View>
        </View>
      </ScrollView>
      <View style={styles.topBar}>
        <View style={styles.topBarRow}>
          <BackButton kind="close" />
        </View>
      </View>
    </SafeAreaView>
  );
}

function Contacts({ db }: { db: AppDatabase }) {
  const { t } = useTranslation();
  const tokens = useTokens();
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
      {contacts.map((contact, index) => (
        <Pressable
          key={contact.id}
          accessibilityRole="link"
          accessibilityLabel={t('clinical.emergency.callContact', {
            name: contact.name,
            number: contact.phoneE164,
          })}
          onPress={() => void Linking.openURL(dialUrl(contact.phoneE164)).catch(() => undefined)}
          testID={`call-contact-${contact.id}`}
          style={({ pressed, hovered }: Interaction) => [
            styles.contact,
            index > 0 && styles.contactDivided,
            (hovered || pressed) && styles.contactActive,
          ]}
        >
          <View style={styles.initial}>
            <Text style={styles.initialText}>{contact.name.slice(0, 1)}</Text>
          </View>
          <View style={styles.contactText}>
            <Text style={styles.contactName}>{contact.name}</Text>
            <View style={styles.ltr}>
              <Text style={styles.contactNumber}>{contact.phoneE164}</Text>
            </View>
          </View>
          <View style={styles.callIcon}>
            <Icon name="call" color={tokens.color.onStatusSevere} size={tokens.iconSizeSmall} />
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      flexDirection: 'column-reverse',
      backgroundColor: tokens.color.emergencyBackground,
    },
    topBar: { paddingHorizontal: tokens.space.md, paddingTop: tokens.space.md },
    topBarRow: {
      width: '100%',
      maxWidth: tokens.breakpoint.contentMaxWidth,
      alignSelf: 'center',
      flexDirection: 'row',
      justifyContent: 'flex-end',
    },
    scroll: { flex: 1 },
    content: {
      flexGrow: 1,
      paddingHorizontal: tokens.space.md,
      paddingVertical: tokens.space.xxl,
    },
    column: {
      width: '100%',
      maxWidth: tokens.breakpoint.contentMaxWidth,
      alignSelf: 'center',
      gap: tokens.space.lg,
    },
    head: { gap: tokens.space.md, alignItems: 'flex-start' },
    mark: {
      width: tokens.primaryButtonHeight,
      height: tokens.primaryButtonHeight,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.statusSevereSoft,
    },
    title: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'auto' },
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
    contacts: {
      gap: tokens.space.sm,
      padding: tokens.space.lg,
      borderWidth: 1,
      borderColor: tokens.color.divider,
      borderRadius: tokens.radius.card,
    },
    contact: {
      minHeight: tokens.primaryButtonHeight,
      flexDirection: 'row',
      alignItems: 'center',
      gap: tokens.space.md,
      paddingVertical: tokens.space.sm,
      paddingHorizontal: tokens.space.sm,
      marginHorizontal: -tokens.space.sm,
      borderRadius: tokens.radius.control,
    },
    contactDivided: { borderTopWidth: 1, borderTopColor: tokens.color.divider },
    contactActive: { backgroundColor: tokens.color.statusSevereSoft },
    initial: {
      width: tokens.touchTarget,
      height: tokens.touchTarget,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.sunken,
    },
    initialText: { ...tokens.type.button, color: tokens.color.ink },
    contactText: { flex: 1, gap: tokens.space.xs },
    contactName: { ...tokens.type.bodyLarge, color: tokens.color.ink, textAlign: 'auto' },
    ltr: { ...ltrLayout, alignItems: 'flex-start', alignSelf: 'flex-start' },
    contactNumber: { ...tokens.type.label, color: tokens.color.inkMuted },
    callIcon: {
      width: tokens.touchTarget,
      height: tokens.touchTarget,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.emergency,
    },
    action: {
      minHeight: tokens.primaryButtonHeight,
      alignSelf: 'stretch',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: tokens.space.sm,
      paddingHorizontal: tokens.space.lg,
      borderWidth: 2,
      borderColor: tokens.color.ink,
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.emergencyBackground,
    },
    actionActive: { backgroundColor: tokens.color.sunken },
    actionLabel: { ...tokens.type.button, color: tokens.color.ink, textAlign: 'center' },
    note: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.space.sm },
    noteText: { ...tokens.type.label, color: tokens.color.inkMuted, flex: 1, textAlign: 'auto' },
  });
