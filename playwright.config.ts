import { defineConfig, devices } from '@playwright/test';

const isCI = Boolean(process.env.CI);

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  workers: isCI ? 1 : undefined,
  reporter: isCI ? [['github'], ['html', { open: 'never' }]] : 'list',
  // `next dev` compila cada ruta la primera vez que se visita; con varios workers en paralelo
  // la navegación tras el login puede superar los 5 s por defecto.
  expect: { timeout: 15_000 },
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // `E2E_BROWSER_CHANNEL=chrome` usa el Chrome instalado, sin descargar Chromium.
        ...(process.env.E2E_BROWSER_CHANNEL && { channel: process.env.E2E_BROWSER_CHANNEL }),
      },
    },
  ],
  webServer: [
    {
      command: 'pnpm --filter @gymtonic/api dev',
      url: 'http://localhost:4000/api/health/ready',
      reuseExistingServer: !isCI,
      timeout: 60_000,
    },
    {
      command: 'pnpm --filter @gymtonic/web dev',
      url: 'http://localhost:5173',
      reuseExistingServer: !isCI,
      timeout: 60_000,
    },
  ],
});
