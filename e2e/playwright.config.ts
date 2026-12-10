import { defineConfig, devices } from '@playwright/test';

const WEB_URL = 'http://127.0.0.1:5173';
const API_URL = 'http://127.0.0.1:3000';

export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 4 : 4,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: WEB_URL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'tablet', use: { viewport: { width: 834, height: 1112 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    {
      command: 'pnpm --filter @hexrealms/api run start',
      url: `${API_URL}/health`,
      env: {
        PORT: '3000',
        HOST: '127.0.0.1',
        AUTH_MODE: 'local',
        NODE_ENV: 'development',
        RATE_LIMIT_MAX: '5000',
        SCENARIO_DIR: '../../content/scenarios/default',
        THEME_DIR: '../../content/themes/default',
        PACK_REGISTRY: '../../content/registry.json',
      },
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: 'pnpm --filter @hexrealms/web run dev --host 127.0.0.1 --port 5173 --strictPort',
      url: WEB_URL,
      // same-origin через Vite-прокси: /api → API, без CORS
      env: { VITE_API_URL: '/api' },
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
