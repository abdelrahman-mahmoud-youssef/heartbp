import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const pkg = JSON.parse(await readFile('package.json', 'utf8'));

async function licenseText(dir) {
  const files = await readdir(dir);
  const name = files.find((f) => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(f));
  return name == null ? null : (await readFile(join(dir, name), 'utf8')).trim();
}

const packages = [];
for (const name of Object.keys(pkg.dependencies).sort()) {
  const dir = join('node_modules', name);
  const meta = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
  packages.push({
    name,
    version: meta.version,
    license: typeof meta.license === 'string' ? meta.license : meta.license.type,
    text: await licenseText(dir),
  });
}

await writeFile('src/features/about/data/licenses.json', `${JSON.stringify(packages, null, 2)}\n`);
console.log(`${packages.length} packages`);
