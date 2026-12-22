import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: '.', testMatch: /shots\.spec\.ts/, timeout: 240_000, workers: 1,
  use: { baseURL: 'http://localhost:4173', locale: 'th-TH', timezoneId: 'Asia/Bangkok' },
  webServer: { command: 'npm run build:demo && npm run preview', cwd: fileURLToPath(new URL('..', import.meta.url)), url: 'http://localhost:4173', timeout: 180_000 },
});
