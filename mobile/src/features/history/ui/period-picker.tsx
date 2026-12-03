import { useTranslation } from 'react-i18next';

import { ChoiceChips } from '@/core/ui/choice-chips';

export function PeriodPicker<P extends 7 | 30 | 90>({
  options,
  value,
  onChange,
}: {
  options: readonly P[];
  value: P;
  onChange: (period: P) => void;
}) {
  const { t } = useTranslation();
  return (
    <ChoiceChips
      label={t('history.period')}
      showLabel={false}
      options={options}
      value={value}
      optionLabel={(option) => t(`history.period${option as 7 | 30 | 90}`)}
      onSelect={onChange}
      testID="period"
      variant="segmented"
    />
  );
}
