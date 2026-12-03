import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Notice } from '@/core/ui/notice';
import { SecondaryButton } from '@/core/ui/secondary-button';

import { useReminderLimit, useReminderPermission } from './use-medications';

export function ReminderNotices() {
  const { t } = useTranslation();
  const { permission, requestExactAlarm } = useReminderPermission();
  const { needed, limit } = useReminderLimit();
  const [lateHidden, setLateHidden] = useState(false);

  const overLimit = needed > limit && (
    <Notice
      tone="warning"
      text={t('reminders.overLimit', { count: needed - limit, needed, limit })}
      testID="reminders-over-limit-notice"
    />
  );
  if (permission == null) return overLimit || null;
  if (permission.notifications !== 'granted') {
    return (
      <>
        <Notice tone="warning" text={t('reminders.offNotice')} testID="reminders-off-notice">
          <SecondaryButton
            label={t('reminders.turnOn')}
            onPress={() => router.push('/reminders')}
          />
        </Notice>
        {overLimit}
      </>
    );
  }
  return (
    <>
      {!permission.exactAlarm && !lateHidden && (
        <Notice tone="warning" text={t('reminders.lateNotice')} testID="reminders-late-notice">
          <SecondaryButton
            label={t('reminders.allowExact')}
            onPress={() => void requestExactAlarm()}
          />
          <SecondaryButton label={t('reminders.hideNotice')} onPress={() => setLateHidden(true)} />
        </Notice>
      )}
      {overLimit}
    </>
  );
}
