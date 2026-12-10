import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import pkg from '../../../../package.json';
import licenses from './licenses.json';

const installed = (name: string) =>
  JSON.parse(readFileSync(join('node_modules', name, 'package.json'), 'utf8')).version;

test('the license list matches the installed dependencies; run scripts/generate-licenses.mjs', () => {
  expect(licenses.map((l) => `${l.name}@${l.version}`)).toEqual(
    Object.keys(pkg.dependencies)
      .sort()
      .map((name) => `${name}@${installed(name)}`),
  );
});
