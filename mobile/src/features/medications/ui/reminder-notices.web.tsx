import { useTranslation } from 'react-i18next';

import { Notice } from '@/core/ui/notice';

export function ReminderNotices() {
  const { t } = useTranslation();
  return <Notice text={t('medications.remindersFromPhone')} testID="reminders-phone-notice" />;
}
