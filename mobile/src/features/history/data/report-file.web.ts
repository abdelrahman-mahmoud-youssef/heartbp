import { Asset } from 'expo-asset';

import arabicRegular from '../../../../assets/fonts/NotoSansArabic-Regular.ttf';
import arabicSemiBold from '../../../../assets/fonts/NotoSansArabic-SemiBold.ttf';
import type { ReportFonts } from '../domain/report-html';

async function base64Of(font: number): Promise<string> {
  const bytes = new Uint8Array(await (await fetch(Asset.fromModule(font).uri)).arrayBuffer());
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export async function loadReportFonts(): Promise<ReportFonts> {
  const [regular, semiBold] = await Promise.all([
    base64Of(arabicRegular),
    base64Of(arabicSemiBold),
  ]);
  return { regular, semiBold };
}

export async function deleteReportFiles(): Promise<void> {}

// The same HTML as the phone's PDF, printed from a hidden frame: the browser's print dialog offers
// "Save as PDF", and nothing is written to disk by the app.
export async function shareReport(html: string): Promise<void> {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;';
  await new Promise<void>((resolve) => {
    frame.onload = () => resolve();
    frame.srcdoc = html;
    document.body.appendChild(frame);
  });
  const view = frame.contentWindow as Window;
  view.addEventListener('afterprint', () => frame.remove(), { once: true });
  view.focus();
  view.print();
}
