import { Asset } from 'expo-asset';
import { Directory, File, Paths } from 'expo-file-system';
import { printToFileAsync } from 'expo-print';
import { shareAsync } from 'expo-sharing';

import arabicRegular from '../../../../assets/fonts/NotoSansArabic-Regular.ttf';
import arabicSemiBold from '../../../../assets/fonts/NotoSansArabic-SemiBold.ttf';
import type { ReportFonts } from '../domain/report-html';

const A4_POINTS = { width: 595, height: 842 };
// iOS ignores the page's @page margin and takes these; Android uses @page.
const IOS_MARGINS_POINTS = { top: 48, bottom: 48, left: 48, right: 48 };

const reportsDirectory = () => new Directory(Paths.cache, 'reports');

async function base64Of(font: number): Promise<string> {
  const [asset] = await Asset.loadAsync(font);
  return new File(asset.localUri ?? asset.uri).base64();
}

export async function loadReportFonts(): Promise<ReportFonts> {
  const [regular, semiBold] = await Promise.all([
    base64Of(arabicRegular),
    base64Of(arabicSemiBold),
  ]);
  return { regular, semiBold };
}

// The PDF holds health data unencrypted, so no copy may outlive the share sheet or the session.
export async function deleteReportFiles(): Promise<void> {
  const directory = reportsDirectory();
  if (directory.exists) directory.delete();
}

export async function shareReport(html: string, fileName: string, dialogTitle: string) {
  await deleteReportFiles();
  const { uri } = await printToFileAsync({ html, ...A4_POINTS, margins: IOS_MARGINS_POINTS });
  const printed = new File(uri);
  try {
    const directory = reportsDirectory();
    directory.create({ idempotent: true });
    const report = new File(directory, fileName);
    await printed.move(report);
    await shareAsync(report.uri, {
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
      dialogTitle,
    });
  } finally {
    if (printed.exists) printed.delete();
    await deleteReportFiles();
  }
}
