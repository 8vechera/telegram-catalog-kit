import { defineConfig } from 'vitest/config';

// Один конфиг на всё монорепо: inline-проекты на каждый workspace.
// Тесты — логика (фильтры, фасеты, URL, схема, dev-сервер _import) в окружении node, без браузера.
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'core',
          root: './packages/core',
          environment: 'node',
          include: ['src/**/*.test.ts', 'vite/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'foxcars',
          root: './apps/foxcars',
          environment: 'node',
          include: ['src/**/*.test.ts', 'vite/**/*.test.ts', 'scripts/**/*.test.ts', 'supabase/functions/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'tbilisi',
          root: './apps/tbilisi',
          environment: 'node',
          include: ['src/**/*.test.ts', 'vite/**/*.test.ts', 'scripts/**/*.test.ts', 'supabase/functions/**/*.test.ts'],
        },
      },
    ],
  },
});
