import { defineConfig } from '@playwright/test';

const PORT = 4319;
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 2 };

export default defineConfig({
  testDir: 'tests',
  outputDir: 'test-results',
  fullyParallel: true,
  reporter: [['list']],
  // Amounts follow the phone's number style, so every test runs in one known locale unless it sets another.
  use: { baseURL: `http://localhost:${PORT}`, locale: 'en-US' },
  webServer: {
    command: 'node tests/serve.mjs',
    url: `http://localhost:${PORT}/__test__/`,
    reuseExistingServer: true,
  },
  projects: [
    { name: 'logic-chromium', testMatch: 'logic/**/*.spec.js', use: { browserName: 'chromium' } },
    { name: 'logic-webkit', testMatch: 'logic/**/*.spec.js', use: { browserName: 'webkit' } },
    { name: 'ui-chromium', testMatch: 'ui/**/*.spec.js', use: { browserName: 'chromium', ...phone } },
    { name: 'ui-webkit', testMatch: 'ui/**/*.spec.js', use: { browserName: 'webkit', ...phone } },
    ...(process.env.SCREENS
      ? [{ name: 'screens', testMatch: 'screens/**/*.spec.js', use: { browserName: 'chromium' } }]
      : []),
  ],
});
