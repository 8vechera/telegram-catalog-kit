/**
 * E2E Тбилиси (Playwright, системный Edge — браузеры Playwright не качаем). Данные — фикстуры (production-сборка):
 * тесты не зависят от _import/ (данные клиента) и проходят где угодно. Телефон 430×932 (целевой экран) и десктоп.
 * Запуск: `npm run test:e2e:tbilisi` (в `check` не входит — долго). Отчёт — playwright-report/ (в .gitignore).
 */
import { defineConfig } from '@playwright/test';

const PORT = 5177;
const isCI = Boolean(process.env['CI']);

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  outputDir: 'test-results',
  expect: { timeout: 10_000 },
  use: {
    baseURL: `http://localhost:${String(PORT)}/`,
    channel: 'msedge',
    // язык интерфейса задаёт тест (localStorage tbilisi.lang), браузер — нейтральный английский
    locale: 'en-US',
    colorScheme: 'light',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'mobile',
      use: { viewport: { width: 430, height: 932 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
    },
    { name: 'desktop', use: { viewport: { width: 1280, height: 900 } } },
  ],
  webServer: {
    // production-сборка на фикстурах (dist-e2e/, в .gitignore) + vite preview: как на Pages, без холодного старта
    // dev-сервера; --bypass-lock — уживается с обычным `npm run dev:tbilisi`
    command: `npx vite build --outDir dist-e2e --emptyOutDir --logLevel warn && npx vite preview --outDir dist-e2e --port ${String(PORT)} --strictPort --bypass-lock`,
    url: `http://localhost:${String(PORT)}/`,
    reuseExistingServer: !isCI,
    timeout: 120_000,
    // заявки (P3): адрес функции — на этот же сервер, ответ подменяют тесты (e2e/telegram.spec.ts); бот — выдуманный
    env: { VITE_DATA_SOURCE: 'fixtures', VITE_LEAD_URL: `http://localhost:${String(PORT)}/__e2e/lead`, VITE_BOT_USERNAME: 'e2e_demo_bot' },
  },
});
