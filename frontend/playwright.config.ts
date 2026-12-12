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
      command:
        'rm -f /tmp/pathclash_e2e.sqlite3 && PATHCLASH_SQLITE_PATH=/tmp/pathclash_e2e.sqlite3 ../backend/.venv/bin/python ../backend/manage.py migrate --noinput && PATHCLASH_SQLITE_PATH=/tmp/pathclash_e2e.sqlite3 ../backend/.venv/bin/python ../backend/manage.py runserver 8009 --noreload',
      url: 'http://localhost:8009/api/health/',
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: 'VITE_API_BASE_URL=http://localhost:8009/api npx vite --port 5179 --strictPort',
      url: 'http://localhost:5179',
      reuseExistingServer: false,
      timeout: 30_000,
    },
  ],
});
