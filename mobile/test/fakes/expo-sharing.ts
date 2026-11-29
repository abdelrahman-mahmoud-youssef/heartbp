import { fakeFileSystem } from './expo-file-system';

export const fakeSharing = {
  shared: [] as { url: string; options: unknown; existed: boolean }[],
  reset() {
    this.shared = [];
  },
};

export async function shareAsync(url: string, options: unknown) {
  fakeSharing.shared.push({ url, options, existed: fakeFileSystem.files.has(url) });
}
