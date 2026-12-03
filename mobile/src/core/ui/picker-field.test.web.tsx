import { act } from 'react';
import { createRoot } from 'react-dom/client';

import i18n from '@/core/i18n/i18n';
import { ThemeProvider } from '@/core/theme/theme-provider';

import { PickerField } from './picker-field';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function renderTime(language: 'ar' | 'en', onChange = jest.fn()) {
  await i18n.changeLanguage(language);
  const container = document.createElement('div');
  document.body.replaceChildren(container);
  await act(async () => {
    createRoot(container).render(
      <ThemeProvider language={language}>
        <PickerField
          label="Time"
          value={new Date(2026, 11, 3, 20, 5)}
          displayValue="8:05 PM"
          mode="time"
          onChange={onChange}
          testID="time"
        />
      </ThemeProvider>,
    );
  });
  const selects = [...container.querySelectorAll('select')];
  const labels = (i: number) => [...selects[i].options].map((o) => o.text);
  return { selects, labels, onChange };
}

test.each(['ar', 'en'] as const)('time in %s is 12-hour with Western digits', async (language) => {
  const { selects, labels } = await renderTime(language);

  expect(labels(0)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12']);
  expect(labels(1).slice(0, 3)).toEqual(['00', '01', '02']);
  expect(labels(2)).toEqual(language === 'ar' ? ['ص', 'م'] : ['AM', 'PM']);
  expect(selects.map((s) => s.value)).toEqual(['8', '5', '1']);
  expect(selects[0].getAttribute('aria-label')).toBe(`Time: ${i18n.t('form.hour')}`);
});

test('choosing 7 keeps the afternoon', async () => {
  const { selects, onChange } = await renderTime('en');

  await act(async () => {
    selects[0].value = '7';
    selects[0].dispatchEvent(new Event('change', { bubbles: true }));
  });

  const chosen: Date = onChange.mock.calls[0][0];
  expect([chosen.getHours(), chosen.getMinutes()]).toEqual([19, 5]);
});
