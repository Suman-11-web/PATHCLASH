import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '../tests/e2e',
  timeout: 45_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5179',
    headless: true,
    trace: 'retain-on-failure',
    launchOptions: {
      args: ['--single-process', '--no-zygote'],
    },
  },
  webServer: [
    {
      command: '../backend/.venv/bin/python ../backend/manage.py runserver 8000 --noreload',
      url: 'http://localhost:8000/api/health/',
      reuseExistingServer: true,
      timeout: 30_000,
    },
    {
      command: 'npx vite --port 5179 --strictPort',
      url: 'http://localhost:5179',
      reuseExistingServer: false,
      timeout: 30_000,
    },
  ],
});
