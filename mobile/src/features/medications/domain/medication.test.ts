import { validateMedication, type MedicationDraft } from './medication-input';
import { EVERY_DAY } from './weekdays';

describe('validateMedication', () => {
  const draft: MedicationDraft = {
    name: '  Amlodipine ',
    doseText: '1 tablet 5 mg',
    instructions: '',
    times: ['20:00', '08:00'],
    weekdays: EVERY_DAY,
    startDate: '2026-04-20',
    endDate: null,
  };

  test('trims text, sorts times and keeps the dose exactly as written', () => {
    const result = validateMedication(draft);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.name).toBe('Amlodipine');
    expect(result.value.doseText).toBe('1 tablet 5 mg');
    expect(result.value.instructions).toBeNull();
    expect(result.value.times).toEqual(['08:00', '20:00']);
  });

  test('keeps the dose text byte for byte, spaces and line breaks included', () => {
    const doseText = '  ½ قرص  بعد الأكل\n';
    const result = validateMedication({ ...draft, doseText });

    expect(result.ok && result.value.doseText).toBe(doseText);
  });

  test.each([
    [{ name: ' ' }, { name: 'required' }],
    [{ doseText: '' }, { doseText: 'required' }],
    [{ times: [] }, { times: 'required' }],
    [{ times: ['08:00', '08:00'] }, { times: 'duplicateTime' }],
    [{ weekdays: 0 }, { weekdays: 'required' }],
    [{ endDate: '2026-04-19' }, { endDate: 'endBeforeStart' }],
    [{ startDate: '2026-02-31' }, { startDate: 'invalidDate' }],
    [{ endDate: '2026-13-01' }, { endDate: 'invalidDate' }],
    [{ name: 'x'.repeat(101) }, { name: 'tooLong' }],
    [{ doseText: 'x'.repeat(201) }, { doseText: 'tooLong' }],
    [{ doseText: '   ' }, { doseText: 'required' }],
  ] as const)('%j is rejected with %j', (change, errors) => {
    expect(validateMedication({ ...draft, ...change })).toEqual({ ok: false, errors });
  });
});
