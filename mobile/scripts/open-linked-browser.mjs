import { chromium } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [webUrl, apiUrl] = process.argv.slice(2);

async function api(method, path, body, token) {
  const response = await fetch(`${apiUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token == null ? {} : { Authorization: `Bearer ${token}` }),
    },
    body: body == null ? undefined : JSON.stringify(body),
  });
  console.log(`${method} ${path}: ${response.status}`);
  if (!response.ok) process.exit(1);
  return response.json();
}

// A throwaway account stands in for a phone; its link code goes straight into the page, never to the console.
const phone = await api('POST', '/v1/auth/device/register', {
  device_secret: randomBytes(32).toString('base64url'),
  kind: 'ios',
});
const { code } = await api('POST', '/v1/link-codes', null, phone.access_token);

const profile = await mkdtemp(join(tmpdir(), 'heartbp-web-'));
const context = await chromium.launchPersistentContext(profile, { headless: false });
const page = context.pages()[0] ?? (await context.newPage());
await page.goto(webUrl);
await page.getByTestId('tab-link').click();
await page.getByTestId('browser-code').fill(code);
await page.getByTestId('keep-linked').click();
await page.getByTestId('link-browser').click();
await page.getByTestId('link-browser-screen').waitFor({ state: 'detached', timeout: 30_000 });
console.log('browser linked; close the window when you are done');
await new Promise((resolve) => context.on('close', resolve));
