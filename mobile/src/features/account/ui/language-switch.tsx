import { useTranslation } from 'react-i18next';

import { chooseLanguage } from '@/core/i18n/choose-language';
import { toLanguage, type Language } from '@/core/i18n/language';
import { ChoiceChips } from '@/core/ui/choice-chips';

const languages: readonly Language[] = ['ar', 'en'];

export function LanguageSwitch() {
  const { t, i18n } = useTranslation();
  const current = toLanguage(i18n.language);
  return (
    <ChoiceChips
      label={t('language.label')}
      showLabel={false}
      options={languages}
      value={current}
      optionLabel={(language) => t(`language.${language}`)}
      onSelect={(language) => {
        if (language !== current) chooseLanguage(language);
      }}
      testID="language"
      variant="segmented"
    />
  );
}
