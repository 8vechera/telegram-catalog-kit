/**
 * Общий конфиг Vite для приложений каталога. Несёт два урока, за которые заплатили сломанной prod-сборкой
 * (в Telegram каталог падал или показывал не тот язык, а e2e и дымовая проверка были зелёными):
 *
 * 1. `resolve.dedupe` — ВСЕ библиотеки, которые импортирует ядро. Ядро подключено через junction в node_modules,
 *    и резолвер иногда давал для него иной путь → вторая копия библиотеки в бандле. 01.12 так задвоился React
 *    (хуки ядра шли во «второй» React → «Cannot read properties of null (reading 'useSyncExternalStore')»),
 *    02.12 — react-i18next (у ядра «пустая» копия без словаря → подписи из базы остались по-русски).
 * 2. Корень приложения — с ЗАГЛАВНОЙ буквой диска (Windows). Запуск из «c:\…» (так открывает VS Code, Git Bash)
 *    давал корень с «c:», а файлы ядра (junction → настоящий путь) — с «C:»: одна библиотека попадала в бандл дважды
 *    (это и было 02.12). Буква выравнивается в normalizeDriveLetter — им же приложение считает свои пути.
 *
 * Модуль грузится из vite.config.ts приложения напрямую в Node (вычитание типов): только стираемый TypeScript,
 * относительные импорты — с расширением `.ts`, из `vite` — только типы.
 */
import type { PluginOption, UserConfig } from 'vite';

/**
 * Библиотеки, которые должны быть в бандле в одном экземпляре: всё, что импортирует ядро (`react`, `react-dom`,
 * `react-i18next`, `i18next`, `zod`), плюс TanStack — общий для приложений (Router, Query) и кандидат в ядро
 * (админка). Подпути (`react-dom/client`, `zod/mini`, `zod/v4/core`) Vite относит к тому же пакету.
 */
export const CORE_DEDUPE: readonly string[] = [
  'react',
  'react-dom',
  'react-i18next',
  'i18next',
  'zod',
  '@tanstack/react-query',
  '@tanstack/react-router',
];

/** `c:\work\app` → `C:\work\app` (Windows); прочие пути — как есть. */
export function normalizeDriveLetter(dir: string): string {
  return dir.replace(/^[a-z](?=:)/, (d) => d.toUpperCase());
}

/** Сборки, отчёты тестов, выгрузки и Python-инструменты — Vite за ними не следит. */
export const WATCH_IGNORED: readonly string[] = [
  '**/_import/**',
  '**/tools/**',
  '**/dist/**',
  '**/dist-*/**',
  '**/playwright-report/**',
  '**/test-results/**',
  '**/.lighthouse/**',
];

/** Напрямую dev-сервер эти файлы не отдаёт (выгрузка — только через свой плагин приложения). */
export const FS_DENY: readonly string[] = ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/_import/**', '**/tools/**'];

export interface CatalogViteOptions {
  /** Папка приложения: `import.meta.dirname` из vite.config.ts (буква диска выравнивается здесь же). */
  appDir: string;
  /** Плагины приложения по порядку — обычно `react()`, `tailwindcss()`, `htmlI18nPlugin(…)`, свои. */
  plugins: PluginOption[];
  /** Константы сборки (`define`). */
  define?: Record<string, string>;
  /** Папка сборки (по умолчанию `dist`). */
  outDir?: string;
  /** Порт dev-сервера (по умолчанию 5173; занят — следующий свободный). */
  port?: number;
  /** Порт `vite preview` (по умолчанию 4173). */
  previewPort?: number;
  /** Ещё библиотеки в `resolve.dedupe` — сверх CORE_DEDUPE. */
  dedupe?: readonly string[];
}

/** Конфиг Vite приложения каталога. Предметное (данные, заставка, preload) — через `plugins` и `define`. */
export function catalogViteConfig(options: CatalogViteOptions): UserConfig {
  return {
    // относительные пути ассетов: сайт работает из любой подпапки GitHub Pages
    base: './',
    plugins: options.plugins,
    root: normalizeDriveLetter(options.appDir),
    define: options.define ?? {},
    server: {
      port: options.port ?? 5173,
      strictPort: false,
      watch: { ignored: [...WATCH_IGNORED] },
      fs: { deny: [...FS_DENY] },
    },
    preview: {
      port: options.previewPort ?? 4173,
    },
    build: {
      outDir: options.outDir ?? 'dist',
      target: 'baseline-widely-available',
      sourcemap: false,
      reportCompressedSize: true,
      // один react-dom ≈ 200 КБ; бандл FoxCars целиком ≈ 490 КБ / 160 КБ gzip — предупреждение о 500 КБ не нужно
      chunkSizeWarningLimit: 600,
    },
    resolve: {
      // одна копия каждой библиотеки ядра на весь бандл (см. шапку модуля); сломанную сборку ловит дымовая проверка
      dedupe: [...CORE_DEDUPE, ...(options.dedupe ?? [])],
    },
  };
}
