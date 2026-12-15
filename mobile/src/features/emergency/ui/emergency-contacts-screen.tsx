import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Platform, StyleSheet, Text, View } from 'react-native';

import { useData } from '@/core/data-services';
import { locationAccess, requestLocationAccess, type LocationAccess } from '@/core/location';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { PrimaryButton } from '@/core/ui/primary-button';
import { Screen } from '@/core/ui/screen';
import { SecondaryButton } from '@/core/ui/secondary-button';
import { Columns } from '@/core/ui/columns';
import { TextField } from '@/core/ui/text-field';
import { ltrLayout } from '@/core/i18n/isolate';

import { pickFromAddressBook } from '../data/address-book';
import {
  validateContact,
  withoutEgyptPrefix,
  type ContactDraft,
  type ContactErrors,
} from '../domain/contact-input';
import { maxEmergencyContacts } from '../domain/emergency-config';

const emptyDraft: ContactDraft = { name: '', phone: '' };

const errorKey = {
  name: { required: 'nameRequired', tooLong: 'nameTooLong', invalid: 'nameRequired' },
  phone: { required: 'phoneRequired', tooLong: 'phoneInvalid', invalid: 'phoneInvalid' },
} as const;

export function EmergencyContactsScreen({ onContinue }: { onContinue?: () => void } = {}) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const { contacts } = useData();
  const { data: list } = useLiveQuery(contacts.listQuery());
  const [draft, setDraft] = useState(emptyDraft);
  const [errors, setErrors] = useState<ContactErrors>({});
  const [pickNotice, setPickNotice] = useState<'chooseDenied' | 'pickedNoPhone' | null>(null);
  const full = list.length >= maxEmergencyContacts;

  const change = (patch: Partial<ContactDraft>) =>
    setDraft((current) => ({ ...current, ...patch }));

  const add = () => {
    const result = validateContact(draft);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    if (contacts.add(result.value) != null) setDraft(emptyDraft);
  };

  const choose = async () => {
    setPickNotice(null);
    const picked = await pickFromAddressBook().catch(() => ({ status: 'cancelled' as const }));
    if (picked.status === 'denied') setPickNotice('chooseDenied');
    if (picked.status !== 'picked') return;
    if (picked.phone == null) setPickNotice('pickedNoPhone');
    setErrors({});
    setDraft({
      name: picked.name,
      phone: picked.phone == null ? '' : withoutEgyptPrefix(picked.phone),
    });
  };

  const error = (field: keyof ContactDraft) => {
    const code = errors[field];
    return code == null ? undefined : t(`emergencyContacts.${errorKey[field][code]}`);
  };

  return (
    <Screen back={onContinue == null} testID="emergency-contacts-screen" sheet>
      <Text accessibilityRole="header" style={styles.title}>
        {t('emergencyContacts.title')}
      </Text>
      <Text style={styles.body}>{t('emergencyContacts.explain')}</Text>

      {list.length === 0 && <Text style={styles.body}>{t('emergencyContacts.empty')}</Text>}
      {list.map((contact) => (
        <View key={contact.id} style={styles.row} testID={`contact-${contact.id}`}>
          <View style={styles.rowText}>
            <Text style={styles.name}>{contact.name}</Text>
            <View style={styles.ltr}>
              <Text style={styles.number}>{contact.phoneE164}</Text>
            </View>
          </View>
          <SecondaryButton
            label={t('emergencyContacts.remove')}
            accessibilityLabel={t('emergencyContacts.removeLabel', { name: contact.name })}
            tone="destructive"
            onPress={() => contacts.remove(contact.id)}
            testID={`remove-${contact.id}`}
          />
        </View>
      ))}

      <Text accessibilityRole="header" style={styles.heading}>
        {t('emergencyContacts.addTitle')}
      </Text>
      {full ? (
        <Text style={styles.body}>{t('emergencyContacts.full')}</Text>
      ) : (
        <>
          {Platform.OS !== 'web' && (
            <SecondaryButton
              label={t('emergencyContacts.choose')}
              onPress={() => void choose()}
              testID="choose-contact"
            />
          )}
          {pickNotice != null && (
            <Text accessibilityLiveRegion="polite" style={styles.body}>
              {t(`emergencyContacts.${pickNotice}`)}
            </Text>
          )}
          <Columns spans={[1, 1]}>
            <TextField
              label={t('emergencyContacts.nameLabel')}
              value={draft.name}
              onChangeText={(name) => change({ name })}
              error={error('name')}
              testID="contact-name"
            />
            <TextField
              label={t('emergencyContacts.phoneLabel')}
              hint={t('emergencyContacts.phoneHint')}
              prefix="+20"
              value={draft.phone}
              onChangeText={(phone) => change({ phone })}
              keyboardType="phone-pad"
              ltr
              error={error('phone')}
              testID="contact-phone"
            />
          </Columns>
          <PrimaryButton label={t('emergencyContacts.add')} onPress={add} testID="add-contact" />
        </>
      )}

      {Platform.OS === 'web' ? (
        <Text style={styles.body}>{t('clinical.emergency.phoneAppOnly')}</Text>
      ) : (
        <LocationSection />
      )}
      {onContinue != null && (
        <SecondaryButton
          label={t('onboarding.continue')}
          onPress={onContinue}
          testID="onboarding-continue"
        />
      )}
    </Screen>
  );
}

function LocationSection() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const [access, setAccess] = useState<LocationAccess | null>(null);

  useEffect(() => {
    let active = true;
    locationAccess().then(
      (value) => active && setAccess(value),
      () => active && setAccess('blocked'),
    );
    return () => {
      active = false;
    };
  }, []);

  const allow = async () =>
    setAccess(await requestLocationAccess().catch(() => 'blocked' as const));

  return (
    <View style={styles.section} testID="location-section">
      <Text accessibilityRole="header" style={styles.heading}>
        {t('emergencyContacts.locationTitle')}
      </Text>
      <Text style={styles.body}>{t('emergencyContacts.locationExplain')}</Text>
      {access === 'granted' && (
        <Text accessibilityLiveRegion="polite" style={styles.body} testID="location-on">
          {t('emergencyContacts.locationOn')}
        </Text>
      )}
      {access === 'askable' && (
        <SecondaryButton
          label={t('emergencyContacts.locationAllow')}
          onPress={() => void allow()}
          testID="allow-location"
        />
      )}
      {access === 'blocked' && (
        <>
          <Text style={styles.body}>{t('emergencyContacts.locationBlocked')}</Text>
          <SecondaryButton
            label={t('emergencyContacts.openSettings')}
            onPress={() => void Linking.openSettings().catch(() => undefined)}
            testID="open-settings"
          />
        </>
      )}
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    title: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'auto' },
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
    name: { ...tokens.type.bodyLarge, color: tokens.color.ink, textAlign: 'auto' },
    number: { ...tokens.type.body, color: tokens.color.inkMuted, fontVariant: ['tabular-nums'] },
    ltr: { ...ltrLayout, alignSelf: 'flex-start' },
    row: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: tokens.space.sm,
      paddingVertical: tokens.space.sm,
      borderBottomWidth: 1,
      borderBottomColor: tokens.color.outline,
    },
    rowText: { flexShrink: 1, gap: tokens.space.xs },
    section: { gap: tokens.space.sm, paddingTop: tokens.space.md },
  });
