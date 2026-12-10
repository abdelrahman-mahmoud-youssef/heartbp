import type { TFunction } from 'i18next';

import { formatDate, formatList, formatTime } from '@/core/i18n/format';
import { isolateLtr } from '@/core/i18n/isolate';
import type { Language } from '@/core/i18n/language';
import { light } from '@/core/theme/tokens';
import { localDateOf, timeOfDay } from '@/features/medications/domain/local-time';
import { EVERY_DAY, weekdaysOf } from '@/features/medications/domain/weekdays';
import type { Measure, ReadingStatus } from '@/features/readings/domain/evaluate-reading';

import type { ReportMedication, ReportSummary, ReportTargets, ResultGroup } from './report';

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

const MARK = `<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M12 21.3s-7.7-4.7-9.8-9.4C.6 8.4 2.8 4.4 6.6 4.4c2.2 0 3.7 1.1 5.4 3 1.7-1.9 3.2-3 5.4-3 3.8 0 6 4 4.4 7.5-2.1 4.7-9.8 9.4-9.8 9.4z" fill="${light.color.accent}"/><polyline points="2.5,12.5 7.5,12.5 9.3,9.5 11.3,15.5 13.3,7.5 15.2,12.5 21.5,12.5" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export function reportHtml(summary: ReportSummary, context: Context): string {
  const { language, t, createdAt, fonts } = context;
  const date = (at: Date) => formatDate(localDateOf(at), language);
  const values = (r: { systolicMmhg: number; diastolicMmhg: number }) =>
    isolateLtr(`${r.systolicMmhg}/${r.diastolicMmhg}`);
  const p = (text: string) => `<p>${escapeHtml(text)}</p>`;
  const td = (value: string, className?: string) =>
    `<td${className == null ? '' : ` class="${className}"`}>${escapeHtml(value)}</td>`;
  const typed = (value: string, className?: string) =>
    `<td${className == null ? '' : ` class="${className}"`}><bdi>${escapeHtml(value)}</bdi></td>`;
  const head = (labels: readonly string[], numeric: readonly number[] = []) =>
    `<thead><tr>${labels
      .map((l, i) => `<th${numeric.includes(i) ? ' class="num"' : ''}>${escapeHtml(l)}</th>`)
      .join('')}</tr></thead>`;
  const tile = (label: string, value: string, note?: string) =>
    `<div class="tile"><div class="tile-label">${escapeHtml(label)}</div><div class="tile-value">${escapeHtml(value)}</div>${
      note == null ? '' : `<div class="tile-note">${escapeHtml(note)}</div>`
    }</div>`;
  const total = summary.readings.length;

  return `<!DOCTYPE html>
<html lang="${language}" dir="${language === 'ar' ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8">
<style>${styles(fonts)}</style>
</head>
<body>
<header class="band">
<div class="brand">${MARK}<span>Cardiology</span></div>
<h1>${escapeHtml(t('report.pdfTitle'))}</h1>
<div class="meta">${p(t('report.period', { from: formatDate(summary.from, language), to: formatDate(summary.to, language) }))}${p(t('report.created', { date: date(createdAt) }))}</div>
</header>
<section class="tiles">
${summary.average == null ? '' : tile(t('report.averageTile'), values(summary.average), t('readings.mmhg'))}
${tile(t('report.count'), String(total))}
${summary.averagePulseBpm == null ? '' : tile(t('report.pulseTile'), String(summary.averagePulseBpm), t('readings.bpm'))}
${summary.highest == null ? '' : tile(t('report.highestTile'), values(summary.highest), date(summary.highest.measuredAt))}
${summary.lowest == null ? '' : tile(t('report.lowestTile'), values(summary.lowest), date(summary.lowest.measuredAt))}
</section>
<section class="panel">
<h2>${escapeHtml(t('clinical.report.targetTitle'))}</h2>
${targetLines(summary.targets, t).map(p).join('\n')}
</section>
<h2>${escapeHtml(t('clinical.report.resultsTitle'))}</h2>
<table class="results">${head([t('report.result'), t('report.count'), ''], [1])}<tbody>${summary.results
    .map(
      ({ group, count }) =>
        `<tr>${td(groupLabel(group, t))}${td(String(count), 'num')}<td class="bar"><span class="fill fill-${groupKind(group)}" style="width:${total === 0 ? 0 : Math.round((count / total) * 100)}%"></span></td></tr>`,
    )
    .join('')}</tbody></table>
<h2>${escapeHtml(t('report.readingsTitle'))}</h2>
<p class="note">${escapeHtml(t('report.unitNote'))}</p>
<table class="striped">${head(
    [
      t('readings.form.date'),
      t('readings.form.time'),
      t('readings.form.systolic'),
      t('readings.form.diastolic'),
      t('report.pulse'),
      t('report.result'),
      t('report.note'),
    ],
    [2, 3, 4],
  )}<tbody>${summary.readings
    .map(
      (r) =>
        `<tr>${td(date(r.measuredAt), 'nowrap')}${td(formatTime(timeOfDay(r.measuredAt.getHours(), r.measuredAt.getMinutes()), language), 'nowrap')}${td(String(r.systolicMmhg), 'num strong')}${td(String(r.diastolicMmhg), 'num strong')}${td(r.pulseBpm == null ? '' : String(r.pulseBpm), 'num')}<td><span class="chip chip-${r.status.kind}">${escapeHtml(statusLabel(r.status, t, language))}</span></td>${typed(r.note ?? '')}</tr>`,
    )
    .join('')}</tbody></table>
<h2>${escapeHtml(t('history.dosesTitle'))}</h2>
${
  summary.medications.length === 0
    ? p(t('report.noMedications'))
    : `<table class="striped">${head(
        [
          t('report.medication'),
          t('report.dose'),
          t('report.schedule'),
          t('today.status.taken'),
          t('today.status.skipped'),
          t('today.status.missed'),
        ],
        [3, 4, 5],
      )}<tbody>${summary.medications
        .map(
          (m) =>
            `<tr>${typed(m.name, 'strong')}${typed(m.doseText)}${td(scheduleText(m, t, language))}${td(String(m.adherence.taken), 'num')}${td(String(m.adherence.skipped), 'num')}${td(String(m.adherence.missed), 'num')}</tr>`,
        )
        .join('')}</tbody></table>`
}
<footer><p>${escapeHtml(t('clinical.report.disclaimer'))}</p></footer>
</body>
</html>`;
}

function groupKind(group: ResultGroup): string {
  return group.startsWith('category:') ? 'category' : group;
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
  const chip = (kind: string, fg: string, bg: string) =>
    `.chip-${kind}{color:${fg};background:${bg};}.fill-${kind}{background:${fg};}`;
  return `${face(fonts.regular, 400)}${face(fonts.semiBold, 600)}
@page{size:A4;margin:14mm 14mm 16mm;}
*{box-sizing:border-box;}
body{margin:0;font-family:'HeartBP Arabic',sans-serif;font-size:10.5pt;line-height:1.5;color:${color.ink};-webkit-print-color-adjust:exact;print-color-adjust:exact;}
p{margin:0 0 3pt;}
h1{font-size:19pt;font-weight:600;margin:4pt 0 4pt;color:#fff;}
h2{font-size:12.5pt;font-weight:600;margin:16pt 0 6pt;padding-bottom:3pt;border-bottom:2px solid ${color.accent};display:inline-block;}
.band{background:${color.ink};color:#fff;border-radius:12pt;padding:14pt 16pt;margin-bottom:12pt;}
.brand{display:flex;align-items:center;gap:6pt;font-weight:600;font-size:11pt;color:${color.accentSoft};}
.meta{display:flex;flex-wrap:wrap;gap:4pt 16pt;color:${color.onRailMuted};font-size:9.5pt;}
.meta p{margin:0;}
.tiles{display:flex;flex-wrap:wrap;gap:8pt;margin-bottom:4pt;}
.tile{flex:1 1 0;min-width:90pt;background:${color.paper};border:1px solid ${color.divider};border-radius:10pt;padding:8pt 10pt;}
.tile-label{font-size:8.5pt;color:${color.inkMuted};}
.tile-value{font-size:17pt;font-weight:600;line-height:1.25;white-space:nowrap;}
.tile-note{font-size:8.5pt;color:${color.inkMuted};}
.panel{background:${color.accentSoft};border-radius:10pt;padding:2pt 12pt 8pt;margin-top:10pt;}
.panel h2{border-bottom-color:${color.accentInk};}
.note{font-size:9pt;color:${color.inkMuted};}
table{width:100%;border-collapse:separate;border-spacing:0;font-size:9.5pt;}
thead{display:table-header-group;}
tr{break-inside:avoid;}
th{background:${color.sunken};font-weight:600;text-align:start;padding:5pt 6pt;}
th:first-child{border-start-start-radius:6pt;border-end-start-radius:6pt;}
th:last-child{border-start-end-radius:6pt;border-end-end-radius:6pt;}
td{text-align:start;vertical-align:top;padding:5pt 6pt;border-bottom:1px solid ${color.divider};white-space:pre-wrap;overflow-wrap:anywhere;}
.striped tbody tr:nth-child(even) td{background:${color.paper};}
.num{text-align:center;font-variant-numeric:tabular-nums;}
.strong{font-weight:600;}
.nowrap{white-space:nowrap;}
.chip{display:inline-block;border-radius:999px;padding:1pt 7pt;font-size:8.5pt;font-weight:600;}
${chip('within', color.statusWithin, color.statusWithinSoft)}${chip('above', color.statusAbove, color.statusAboveSoft)}${chip('below', color.statusBelow, color.statusBelowSoft)}${chip('severe', color.statusSevere, color.statusSevereSoft)}${chip('category', color.inkMuted, color.sunken)}
.results td{vertical-align:middle;}
.bar{width:45%;}
.fill{display:block;height:7pt;border-radius:999px;min-width:3pt;}
footer{margin-top:18pt;padding:8pt 10pt;border-radius:8pt;background:${color.sunken};color:${color.inkMuted};font-size:8.5pt;}`;
}
