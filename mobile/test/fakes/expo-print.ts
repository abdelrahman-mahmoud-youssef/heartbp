import { fakeFileSystem } from './expo-file-system';

export const fakePrint = {
  fail: false,
  printed: [] as { html: string; width?: number; height?: number }[],
  reset() {
    this.fail = false;
    this.printed = [];
  },
};

export async function printToFileAsync(options: { html: string; width?: number; height?: number }) {
  if (fakePrint.fail) throw new Error('print failed');
  fakePrint.printed.push(options);
  const uri = 'file:///cache/Print/printed.pdf';
  fakeFileSystem.files.add(uri);
  return { uri, numberOfPages: 1 };
}
