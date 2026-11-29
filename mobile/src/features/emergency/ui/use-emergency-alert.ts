import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AuditLog } from '@/core/audit/audit-log';
import { newId } from '@/core/db/ids';
import { formatDate, formatTime } from '@/core/i18n/format';
import { toLanguage } from '@/core/i18n/language';
import { useServices } from '@/core/providers';
import { localDateOf } from '@/features/medications/domain/local-time';

import { ContactsRepository } from '../data/contacts-repository';
import { composeSms } from '../data/emergency-sms';
import { freshFix, lastKnownFix, locationAccess } from '../data/emergency-location';
import { emergencyLocationTimeoutMs } from '../domain/emergency-config';
import { mapLink, type Fix } from '../domain/emergency-message';

export type LocationState =
  | { status: 'locating'; fallback: Fix | null }
  | { status: 'fresh'; fix: Fix }
  | { status: 'lastKnown'; fix: Fix }
  | { status: 'off' }
  | { status: 'unavailable' };

// Reads location only when permission was already given: a system dialog here would cover the call button.
export function useEmergencyLocation(): LocationState {
  const [state, setState] = useState<LocationState>({ status: 'locating', fallback: null });

  useEffect(() => {
    let active = true;
    const locate = async () => {
      if ((await locationAccess().catch(() => 'blocked')) !== 'granted') {
        if (active) setState({ status: 'off' });
        return;
      }
      const last = await lastKnownFix();
      if (active && last != null) setState({ status: 'locating', fallback: last });
      const fresh = await freshFix(emergencyLocationTimeoutMs);
      if (!active) return;
      if (fresh != null) setState({ status: 'fresh', fix: fresh });
      else setState(last != null ? { status: 'lastKnown', fix: last } : { status: 'unavailable' });
    };
    void locate();
    return () => {
      active = false;
    };
  }, []);

  return state;
}

export function fixOf(state: LocationState): { fix: Fix; fresh: boolean } | null {
  switch (state.status) {
    case 'fresh':
      return { fix: state.fix, fresh: true };
    case 'lastKnown':
      return { fix: state.fix, fresh: false };
    case 'locating':
      return state.fallback == null ? null : { fix: state.fallback, fresh: false };
    default:
      return null;
  }
}

const pad = (n: number) => String(n).padStart(2, '0');

export function useFixTime(): (fix: Fix) => { date: string; time: string } {
  const { i18n } = useTranslation();
  const language = toLanguage(i18n.language);
  return useCallback(
    (fix: Fix) => ({
      date: formatDate(localDateOf(fix.at), language),
      time: formatTime(`${pad(fix.at.getHours())}:${pad(fix.at.getMinutes())}`, language),
    }),
    [language],
  );
}

// The database may still be opening or may have failed; the message then opens with no recipients.
function useContactsReader() {
  const { database } = useServices();
  return useCallback(() => {
    if (database.status !== 'ready') return [];
    try {
      return new ContactsRepository(database.db, newId, () => new Date()).listQuery().all();
    } catch {
      return [];
    }
  }, [database]);
}

export function useEmergencyAlert(location: LocationState) {
  const { t } = useTranslation();
  const { database } = useServices();
  const readContacts = useContactsReader();
  const fixTime = useFixTime();
  const contactCount = useMemo(() => readContacts().length, [readContacts]);
  const [smsUnavailable, setSmsUnavailable] = useState(false);

  const alertContacts = useCallback(async () => {
    const located = fixOf(location);
    const lines = [t('clinical.emergency.smsHelp')];
    if (located != null) {
      const link = mapLink(located.fix);
      lines.push(
        located.fresh
          ? t('clinical.emergency.smsLocation', { link })
          : t('clinical.emergency.smsLastKnown', { link, ...fixTime(located.fix) }),
      );
    }
    const numbers = readContacts().map((c) => c.phoneE164);
    const outcome = await composeSms(numbers, lines.join('\n\n')).catch(
      () => 'unavailable' as const,
    );
    if (outcome === 'unavailable') setSmsUnavailable(true);
    // Only a confirmed send is a notified contact (§8); Android never confirms one.
    if (outcome === 'sent' && database.status === 'ready') {
      try {
        new AuditLog(database.db, newId, () => new Date()).record('contact_notified', null);
      } catch {
        // The message matters more than its audit row.
      }
    }
  }, [location, t, fixTime, readContacts, database]);

  return { alertContacts, contactCount, smsUnavailable };
}
