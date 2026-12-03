import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const NATIVE_ONLY = [
  'expo-secure-store',
  'expo-notifications',
  'expo-background-task',
  'expo-task-manager',
  'expo-sms',
  'expo-contacts',
  'expo-print',
  'expo-sharing',
  'expo-file-system',
  '@maplibre/maplibre-react-native',
  '@react-native-community/datetimepicker',
  'expo-sqlite/kv-store',
  'expo-sqlite/build/Storage',
];

const dir = join(process.argv[2], '_expo/static/js/web');
const sources = new Set();
for (const name of await readdir(dir)) {
  if (!name.endsWith('.map')) continue;
  const map = JSON.parse(await readFile(join(dir, name), 'utf8'));
  for (const part of map.sections ?? [{ map }]) {
    for (const source of part.map.sources ?? []) sources.add(source.replaceAll('\\', '/'));
  }
}

let leaked = 0;
for (const name of NATIVE_ONLY) {
  const hit = [...sources].find(
    (s) => s.includes(`/node_modules/${name}/`) || s.includes(`/node_modules/${name}.`),
  );
  if (hit != null) leaked += 1;
  console.log(`${name}: ${hit == null ? 'not in the web bundle' : `IN THE WEB BUNDLE (${hit})`}`);
}
console.log(`${sources.size} source files in the web bundle`);
process.exitCode = leaked === 0 ? 0 : 1;
