import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const [outputDir] = process.argv.slice(2);
const apiOrigin = new URL(process.env.HEARTBP_API_BASE_URL).origin;
const TILES = 'https://tiles.openfreemap.org';

// 'wasm-unsafe-eval' lets SQLite's WebAssembly start; blob: workers are MapLibre's tile workers.
// Inline styles come from react-native-web and the print view; no inline script is allowed.
const csp = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${TILES}`,
  "font-src 'self' data:",
  `connect-src 'self' ${apiOrigin} ${TILES}`,
  "frame-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

const always = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'no-referrer' },
  { key: 'Permissions-Policy', value: 'geolocation=(self), camera=(), microphone=(self)' },
];
const hashed = [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }];

const config = {
  headers: [
    { source: '**', headers: [...always, { key: 'Cache-Control', value: 'no-cache' }] },
    { source: '_expo/**', headers: hashed },
    { source: 'assets/**', headers: hashed },
  ],
};

await writeFile(join(outputDir, 'serve.json'), `${JSON.stringify(config, null, 2)}\n`);
console.log(`serve.json written for API origin ${apiOrigin}`);
