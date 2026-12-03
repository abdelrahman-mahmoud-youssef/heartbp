import { expect, test } from '@playwright/test';
import { randomBytes } from 'node:crypto';

const API_URL = process.env.HEARTBP_API_BASE_URL as string;

async function api(method: string, path: string, body?: unknown, token?: string) {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token == null ? {} : { Authorization: `Bearer ${token}` }),
    },
    body: body == null ? undefined : JSON.stringify(body),
  });
  expect(response.ok, `${method} ${path} = ${response.status}`).toBe(true);
  return response.status === 204 ? null : response.json();
}

// Step results only: tokens and the link code never reach the output.
test('a browser links with a code, keeps a reading across a reload, switches to Arabic and lists hospitals', async ({
  page,
}) => {
  const violations: string[] = [];
  await page.exposeFunction('reportViolation', (v: string) => violations.push(v));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) =>
      (window as unknown as { reportViolation: (v: string) => void }).reportViolation(
        e.violatedDirective,
      ),
    );
  });

  const phone = await api('POST', '/v1/auth/device/register', {
    device_secret: randomBytes(32).toString('base64url'),
    kind: 'ios',
  });
  const { code } = await api('POST', '/v1/link-codes', undefined, phone.access_token);

  await test.step('link the browser with the code, keeping it linked', async () => {
    await page.goto('/');
    expect(await page.evaluate(() => crossOriginIsolated)).toBe(true);
    await page.getByTestId('tab-link').click();
    await page.getByTestId('browser-code').fill(code);
    await page.getByTestId('keep-linked').click();
    await page.getByTestId('link-browser').click();
    await expect(page.getByTestId('link-browser-screen')).toHaveCount(0);
  });

  await test.step('add a reading', async () => {
    await page.goto('/readings');
    await page.getByTestId('add-reading').click();
    await page.getByTestId('systolic').fill('128');
    await page.getByTestId('diastolic').fill('82');
    const pushed = page.waitForResponse((r) => r.url().endsWith('/v1/sync/push') && r.ok());
    await page.getByTestId('save-reading').click();
    await pushed;
    await expect(page.getByTestId('readings-screen')).toBeVisible();
    await expect(page.locator('[data-testid^="reading-0"]').first()).toBeVisible();
  });

  await test.step('after a reload the reading comes back from the server', async () => {
    await page.reload();
    await page.goto('/readings');
    await expect(page.locator('[data-testid^="reading-0"]').first()).toBeVisible({
      timeout: 30_000,
    });
    expect(await page.evaluate(() => Object.keys(localStorage).sort())).not.toContain(
      'heartbp.readings',
    );
  });

  await test.step('switching to Arabic sets dir="rtl" on the page', async () => {
    await page.goto('/settings');
    await page.getByTestId('language-ar').click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  });

  await test.step('the hospitals screen lists hospitals', async () => {
    await page.goto('/hospitals');
    await expect(page.getByTestId('hospitals-screen')).toBeVisible();
    await expect(page.locator('[data-testid^="hospital-node/"]').first()).toBeVisible();
  });

  expect(violations).toEqual([]);
  await api('DELETE', '/v1/me', undefined, phone.access_token);
});
