import ar from '@/core/i18n/ar.json';
import en from '@/core/i18n/en.json';
import i18n from '@/core/i18n/i18n';
import type { Language } from '@/core/i18n/language';

import { summarizeReport, type ReportReading } from './report';
import { escapeHtml, reportHtml } from './report-html';

const fonts = { regular: 'UkVHVUxBUg==', semiBold: 'U0VNSUJPTEQ=' };
const createdAt = new Date('2026-11-29T10:00:00');

const reading = (overrides: Partial<ReportReading> = {}): ReportReading => ({
  measuredAt: new Date('2026-11-28T08:05:00'),
  systolicMmhg: 142,
  diastolicMmhg: 91,
  pulseBpm: 76,
  note: null,
  status: { kind: 'category', name: 'stage2' },
  ...overrides,
});

function html(language: Language, input: Partial<Parameters<typeof summarizeReport>[0]> = {}) {
  const summary = summarizeReport({
    readings: [reading()],
    targets: null,
    medications: [],
    schedules: [],
    doses: [],
    today: '2026-11-29',
    days: 30,
    ...input,
  });
  return reportHtml(summary, { language, t: i18n.getFixedT(language), createdAt, fonts });
}

const translations = { ar, en };

test.each([
  ['&', '&amp;'],
  ['<b>', '&lt;b&gt;'],
  ['"x"', '&quot;x&quot;'],
  ["it's", 'it&#39;s'],
  ['plain نص', 'plain نص'],
  ['&amp;', '&amp;amp;'],
])('escapeHtml(%j) is %j', (text, escaped) => {
  expect(escapeHtml(text)).toBe(escaped);
});

test('names and notes typed by the patient are escaped', () => {
  const page = html('en', {
    readings: [reading({ note: '<img src=x onerror=alert(1)> & "more"' })],
    medications: [
      { id: 'm1', name: '<script>alert(1)</script>', doseText: '5 mg & 1/2', active: true },
    ],
    schedules: [{ medicationId: 'm1', timeOfDay: '08:00', weekdays: 127 }],
  });

  expect(page).not.toContain('<script>');
  expect(page).not.toContain('<img');
  expect(page).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  expect(page).toContain('&lt;img src=x onerror=alert(1)&gt; &amp; &quot;more&quot;');
  expect(page).toContain('5 mg &amp; 1/2');
});

test('the Arabic report is right to left and the English one left to right', () => {
  expect(html('ar')).toContain('<html lang="ar" dir="rtl">');
  expect(html('en')).toContain('<html lang="en" dir="ltr">');
});

test.each(['ar', 'en'] as const)(
  'the %s report embeds the Arabic font and ends with the disclaimer',
  (language) => {
    const page = html(language);

    expect(page).toContain(`url(data:font/ttf;base64,${fonts.regular})`);
    expect(page).toContain(`url(data:font/ttf;base64,${fonts.semiBold})`);
    expect(page).toContain(
      `<footer><p>${escapeHtml(translations[language].clinical.report.disclaimer)}</p></footer>`,
    );
    expect(page).toContain(escapeHtml(translations[language].report.pdfTitle));
  },
);

test('dates, times and values use Western digits in Arabic', () => {
  const page = html('ar');

  expect(page).not.toMatch(/[٠-٩۰-۹]/);
  expect(page).toContain(
    '<td class="num strong">142</td><td class="num strong">91</td><td class="num">76</td>',
  );
  expect(page).toContain('8:05');
});

test('without targets the report says so and names the guideline range of each reading', () => {
  const page = html('en');

  expect(page).toContain(en.clinical.report.noTarget);
  expect(page).toContain(
    '<td>American Heart Association range: Stage 2</td><td class="num">1</td>',
  );
});

test('with targets the report lists each limit, who set them and the result of each reading', () => {
  const page = html('en', {
    readings: [reading({ status: { kind: 'above', measures: ['systolic', 'diastolic'] } })],
    targets: {
      systolicUpperMmhg: 135,
      systolicLowerMmhg: null,
      diastolicUpperMmhg: 85,
      diastolicLowerMmhg: null,
      pulseLowerBpm: 50,
      pulseUpperBpm: null,
      setBy: 'doctor',
    },
  });

  expect(page).not.toContain(en.clinical.report.noTarget);
  expect(page).toContain('<p>Top number no higher than 135\u00a0mmHg</p>');
  expect(page).toContain('<p>Bottom number no higher than 85\u00a0mmHg</p>');
  expect(page).toContain('<p>Pulse no lower than 50 bpm</p>');
  expect(page).not.toContain('Top number no lower than');
  expect(page).toContain(`<p>${en.clinical.report.targetByDoctor}</p>`);
  expect(page).toContain(
    '<span class="chip chip-above">Above target: top number, bottom number</span>',
  );
  expect(page).toContain('<td>Above target</td><td class="num">1</td>');
});

test('medications show their times and days with their dose counts', () => {
  const page = html('en', {
    medications: [{ id: 'm1', name: 'Amlodipine', doseText: '5 mg', active: true }],
    schedules: [
      { medicationId: 'm1', timeOfDay: '08:00', weekdays: 127 },
      { medicationId: 'm1', timeOfDay: '20:00', weekdays: 0b0000010 },
    ],
    doses: [{ medicationId: 'm1', scheduledLocal: '2026-11-28T08:00', status: 'taken' }],
  });

  expect(page).toContain(
    '<td class="strong"><bdi>Amlodipine</bdi></td><td><bdi>5 mg</bdi></td><td>8:00 AM: Every day\n8:00 PM: Monday</td><td class="num">1</td><td class="num">0</td><td class="num">0</td>',
  );
});

test('without current medications the report says so', () => {
  expect(html('en')).toContain(`<p>${en.report.noMedications}</p>`);
});
