import type { i18n as I18n } from 'i18next';

import type { ReminderText } from '@/features/medications/data/reminder-notifications';

export const reminderText = (i18n: I18n) => (): ReminderText => ({
  title: i18n.t('medications.reminderTitle'),
  body: i18n.t('medications.reminderBody'),
  measureTitle: i18n.t('readings.reminderTitle'),
  measureBody: i18n.t('readings.reminderBody'),
  channelName: i18n.t('medications.reminderChannelName'),
  channelDescription: i18n.t('medications.reminderChannelDescription'),
});
