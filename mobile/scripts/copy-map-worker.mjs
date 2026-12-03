import { copyFile, mkdir } from 'node:fs/promises';

// MapLibre 6 starts its worker from a file next to its own module, which Metro never emits.
await mkdir('public', { recursive: true });
await copyFile(
  'node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs',
  'public/maplibre-gl-worker.mjs',
);
console.log('maplibre-gl-worker.mjs copied to public/');
