import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const routes = [
  '/',
  '/readings',
  '/reading/new',
  '/targets',
  '/assistant',
  '/breathing',
  '/report',
  '/medications',
  '/medication/new',
  '/symptoms',
  '/emergency',
  '/hospitals',
  '/more',
  '/reminder-settings',
  '/devices',
  '/link-device',
  '/emergency-contacts',
  '/emergency-number',
];
const widths = [390, 1440];

for (const language of ['ar', 'en'] as const) {
  test(`in ${language}, no screen has a serious or critical accessibility violation`, async ({
    page,
  }) => {
    test.setTimeout(900_000);
    const found: string[] = [];
    const check = async (route: string, width: number) => {
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      for (const v of violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) {
        found.push(`${route} at ${width}: ${v.id} (${v.nodes.length})`);
      }
    };

    await page.addInitScript((lang) => localStorage.setItem('heartbp.language', lang), language);
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      if (width === widths[0]) {
        await expect(page.getByTestId('link-browser-screen')).toBeVisible();
        await check('/link', width);
        await page.getByTestId('tab-link').click();
        await check('/link (code)', width);
        await page.getByTestId('tab-new').click();
        await page.getByTestId('start-account').click();
      }
      await expect(page.getByTestId('today-screen')).toBeVisible();
      for (const route of routes) {
        await page.goto(route);
        await page.locator('[data-testid$="-screen"]').first().waitFor();
        await page.waitForTimeout(1500);
        await check(route, width);
      }
    }

    expect(found).toEqual([]);
  });
}
