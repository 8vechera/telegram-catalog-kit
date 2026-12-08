/**
 * E2E (Playwright, системный Edge — браузеры Playwright не качаем). Данные — фикстуры
 * (production-сборка): тесты не зависят от _import/ и проходят в CI.
 * Запуск: `npm run test:e2e` (в `check` не входит — долго). Отчёт — playwright-report/ (в .gitignore).
 */
import { defineConfig } from '@playwright/test';

const PORT = 5174;
const isCI = Boolean(process.env['CI']);

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  outputDir: 'test-results',
  // первая волна тестов идёт параллельно на только что поднятом сервере — первый экран бывает > 5 с (02.12)
  expect: { timeout: 10_000 },
  use: {
    baseURL: `http://localhost:${String(PORT)}/`,
    channel: 'msedge',
    // браузер «русский», а интерфейс — на языке из src/i18n/locale.ts (en): язык браузера на него не влияет
    locale: 'ru-RU',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 900 } } },
    {
      name: 'mobile',
      use: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
    },
  ],
  webServer: {
    // production-сборка на фикстурах (dist-e2e/, в .gitignore) + vite preview: как на Pages и без
    // холодного старта dev-сервера; --bypass-lock — уживается с обычным `npm run dev`
    command: `npx vite build --outDir dist-e2e --emptyOutDir --logLevel warn && npx vite preview --outDir dist-e2e --port ${String(PORT)} --strictPort --bypass-lock`,
    url: `http://localhost:${String(PORT)}/`,
    reuseExistingServer: !isCI,
    timeout: 120_000,
    env: {
      VITE_DATA_SOURCE: 'fixtures',
      // выдуманный ник: проверяем ссылку, а не реальный чат
      VITE_MANAGER_USERNAME: 'demo_manager_e2e',
    },
  },
});
