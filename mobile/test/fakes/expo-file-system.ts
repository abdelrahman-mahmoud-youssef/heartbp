type Location = string | { uri: string };

const join = (parts: Location[]) =>
  parts.map((part) => (typeof part === 'string' ? part : part.uri)).join('/');

export const fakeFileSystem = {
  files: new Set<string>(),
  directories: new Set<string>(),
  reset() {
    this.files.clear();
    this.directories.clear();
  },
};

export const Paths = { cache: { uri: 'file:///cache' } };

export class File {
  uri: string;

  constructor(...parts: Location[]) {
    this.uri = join(parts);
  }

  get exists() {
    return fakeFileSystem.files.has(this.uri);
  }

  delete() {
    fakeFileSystem.files.delete(this.uri);
  }

  async move(destination: File) {
    fakeFileSystem.files.delete(this.uri);
    fakeFileSystem.files.add(destination.uri);
    this.uri = destination.uri;
  }

  async base64() {
    return 'Zm9udA==';
  }
}

export class Directory {
  uri: string;

  constructor(...parts: Location[]) {
    this.uri = join(parts);
  }

  get exists() {
    return fakeFileSystem.directories.has(this.uri);
  }

  create() {
    fakeFileSystem.directories.add(this.uri);
  }

  delete() {
    fakeFileSystem.directories.delete(this.uri);
    for (const file of fakeFileSystem.files) {
      if (file.startsWith(`${this.uri}/`)) fakeFileSystem.files.delete(file);
    }
  }
}
