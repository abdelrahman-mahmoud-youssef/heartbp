import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  reporter: 'list',
  timeout: 120_000,
  use: { baseURL: process.env.HEARTBP_WEB_URL, trace: 'off' },
});
