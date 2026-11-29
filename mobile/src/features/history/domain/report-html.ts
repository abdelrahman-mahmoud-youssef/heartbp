import type { TFunction } from 'i18next';

import { formatDate, formatList, formatTime } from '@/core/i18n/format';
import { isolateLtr } from '@/core/i18n/isolate';
import type { Language } from '@/core/i18n/language';
import { light } from '@/core/theme/tokens';
import { localDateOf, timeOfDay } from '@/features/medications/domain/local-time';
import { EVERY_DAY, weekdaysOf } from '@/features/medications/domain/weekdays';
import type { Measure, ReadingStatus } from '@/features/readings/domain/evaluate-reading';

import type {
  ReportMedication,
  ReportReading,
  ReportSummary,
  ReportTargets,
  ResultGroup,
} from './report';

export type ReportFonts = { regular: string; semiBold: string };

type Context = { language: Language; t: TFunction; createdAt: Date; fonts: ReportFonts };

const entities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => entities[c]);
}

export function reportHtml(summary: ReportSummary, context: Context): string {
  const { language, t, createdAt, fonts } = context;
  const date = (at: Date) => formatDate(localDateOf(at), language);
  const pressure = (r: { systolicMmhg: number; diastolicMmhg: number }) =>
    isolateLtr(
      t('readings.averageValue', { systolic: r.systolicMmhg, diastolic: r.diastolicMmhg }),
    );
  const p = (text: string) => `<p>${escapeHtml(text)}</p>`;
  const cells = (tag: 'th' | 'td', values: readonly string[]) =>
    values.map((v) => `<${tag}>${escapeHtml(v)}</${tag}>`).join('');
  const table = (head: readonly string[], rows: readonly (readonly string[])[]) =>
    `<table><thead><tr>${cells('th', head)}</tr></thead><tbody>${rows
      .map((row) => `<tr>${cells('td', row)}</tr>`)
      .join('')}</tbody></table>`;

  const extreme = (key: 'highest' | 'lowest', r: ReportReading | null) =>
    r == null
      ? ''
      : p(t(`clinical.report.${key}`, { value: pressure(r), date: date(r.measuredAt) }));

  return `<!DOCTYPE html>
<html lang="${language}" dir="${language === 'ar' ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8">
<style>${styles(fonts)}</style>
</head>
<body>
<h1>${escapeHtml(t('report.pdfTitle'))}</h1>
${p(t('report.period', { from: formatDate(summary.from, language), to: formatDate(summary.to, language) }))}
${p(t('report.created', { date: date(createdAt) }))}
<h2>${escapeHtml(t('report.summaryTitle'))}</h2>
${p(t('history.readingCount', { count: summary.readings.length }))}
${summary.average == null ? '' : p(t('history.average', { value: pressure(summary.average) }))}
${summary.averagePulseBpm == null ? '' : p(t('report.averagePulse', { value: summary.averagePulseBpm }))}
${extreme('highest', summary.highest)}
${extreme('lowest', summary.lowest)}
<h2>${escapeHtml(t('clinical.report.targetTitle'))}</h2>
${targetLines(summary.targets, t).map(p).join('\n')}
<h2>${escapeHtml(t('clinical.report.resultsTitle'))}</h2>
${table(
  [t('report.result'), t('report.count')],
  summary.results.map(({ group, count }) => [groupLabel(group, t), String(count)]),
)}
<h2>${escapeHtml(t('report.readingsTitle'))}</h2>
${p(t('report.unitNote'))}
${table(
  [
    t('readings.form.date'),
    t('readings.form.time'),
    t('readings.form.systolic'),
    t('readings.form.diastolic'),
    t('report.pulse'),
    t('report.result'),
    t('report.note'),
  ],
  summary.readings.map((r) => [
    date(r.measuredAt),
    formatTime(timeOfDay(r.measuredAt.getHours(), r.measuredAt.getMinutes()), language),
    String(r.systolicMmhg),
    String(r.diastolicMmhg),
    r.pulseBpm == null ? '' : String(r.pulseBpm),
    statusLabel(r.status, t, language),
    r.note ?? '',
  ]),
)}
<h2>${escapeHtml(t('history.dosesTitle'))}</h2>
${
  summary.medications.length === 0
    ? p(t('report.noMedications'))
    : table(
        [
          t('report.medication'),
          t('report.dose'),
          t('report.schedule'),
          t('today.status.taken'),
          t('today.status.skipped'),
          t('today.status.missed'),
        ],
        summary.medications.map((m) => [
          m.name,
          m.doseText,
          scheduleText(m, t, language),
          String(m.adherence.taken),
          String(m.adherence.skipped),
          String(m.adherence.missed),
        ]),
      )
}
<footer>${p(t('clinical.report.disclaimer'))}</footer>
</body>
</html>`;
}

function targetLines(targets: ReportTargets | null, t: TFunction): string[] {
  if (targets == null) return [t('clinical.report.noTarget')];
  const limits = [
    ['systolicUpper', targets.systolicUpperMmhg],
    ['systolicLower', targets.systolicLowerMmhg],
    ['diastolicUpper', targets.diastolicUpperMmhg],
    ['diastolicLower', targets.diastolicLowerMmhg],
    ['pulseUpper', targets.pulseUpperBpm],
    ['pulseLower', targets.pulseLowerBpm],
  ] as const;
  return [
    ...limits.flatMap(([key, value]) =>
      value == null ? [] : [t(`clinical.report.limit.${key}`, { value })],
    ),
    t(
      targets.setBy === 'doctor'
        ? 'clinical.report.targetByDoctor'
        : 'clinical.report.targetByPatient',
    ),
  ];
}

function groupLabel(group: ResultGroup, t: TFunction): string {
  if (group.startsWith('category:')) {
    const name = group.slice('category:'.length);
    return t('clinical.report.result.category', {
      category: t(`clinical.category.${name}` as 'clinical.category.normal'),
    });
  }
  return t(`clinical.report.result.${group as 'severe' | 'above' | 'below' | 'within'}`);
}

function statusLabel(status: ReadingStatus, t: TFunction, language: Language): string {
  const measures = (list: readonly Measure[]) =>
    formatList(
      list.map((m) => t(`clinical.measure.${m}`)),
      language,
    );
  switch (status.kind) {
    case 'above':
      return t('clinical.report.result.aboveMeasures', { measures: measures(status.measures) });
    case 'below':
      return t('clinical.report.result.belowMeasures', { measures: measures(status.measures) });
    case 'category':
      return groupLabel(`category:${status.name}`, t);
    default:
      return groupLabel(status.kind, t);
  }
}

function scheduleText(medication: ReportMedication, t: TFunction, language: Language): string {
  const masks = [...new Set(medication.schedules.map((s) => s.weekdays))];
  return masks
    .map((mask) => {
      const times = formatList(
        medication.schedules
          .filter((s) => s.weekdays === mask)
          .map((s) => formatTime(s.timeOfDay, language)),
        language,
      );
      const days =
        mask === EVERY_DAY
          ? t('report.everyDay')
          : formatList(
              weekdaysOf(mask).map((d) => t(`weekday.${d}` as 'weekday.0')),
              language,
            );
      return `${times}: ${days}`;
    })
    .join('\n');
}

function styles(fonts: ReportFonts): string {
  const { color } = light;
  const face = (base64: string, weight: number) =>
    `@font-face{font-family:'HeartBP Arabic';font-weight:${weight};src:url(data:font/ttf;base64,${base64}) format('truetype');}`;
  return `${face(fonts.regular, 400)}${face(fonts.semiBold, 600)}
@page{size:A4;margin:17mm;}
body{margin:0;font-family:'HeartBP Arabic',sans-serif;font-size:11pt;line-height:1.5;color:${color.ink};}
h1{font-size:18pt;font-weight:600;margin:0 0 6pt;}
h2{font-size:13pt;font-weight:600;margin:16pt 0 6pt;}
p{margin:0 0 4pt;}
table{width:100%;border-collapse:collapse;font-size:10pt;}
thead{display:table-header-group;}
tr{break-inside:avoid;}
th,td{text-align:start;vertical-align:top;padding:4pt 6pt;border-bottom:1px solid ${color.outline};white-space:pre-wrap;overflow-wrap:anywhere;}
th{font-weight:600;}
footer{margin-top:20pt;padding-top:6pt;border-top:1px solid ${color.outline};color:${color.inkMuted};font-size:9pt;}`;
}
