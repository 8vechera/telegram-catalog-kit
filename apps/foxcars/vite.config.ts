import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {
  catalogViteConfig,
  normalizeDriveLetter,
  supabasePreload,
  tmaDevkitMock,
} from '@catalog-kit/core/vite';
import { defineConfig, loadEnv } from 'vite';
import { carsPageUrl } from './src/data/supabase-url.ts';
import { htmlI18nPlugin } from './vite/html-i18n.ts';
import { importDevServer, preloadImportData } from './vite/import-server.ts';
import { splashPlugin } from './vite/splash.ts';

/**
 * Папка приложения — с ЗАГЛАВНОЙ буквой диска (Windows). Запуск из «c:\…» (VS Code, Git Bash) давал корень Vite с «c:»,
 * а файлы ядра (junction → настоящий путь) — с «C:»: одна и та же библиотека попадала в бандл дважды. 02.12 так
 * вышло с react-i18next — у ядра была «пустая» копия без словаря, и подписи значений из базы (штаты, повреждения)
 * остались по-русски. Корень (`root`) и `resolve.dedupe` всех библиотек ядра — в catalogViteConfig
 * (`@catalog-kit/core/vite`, там же история обеих поломок); здесь — тот же путь для своих плагинов и .env.
 */
const appDir = normalizeDriveLetter(import.meta.dirname);

/**
 * Режим `localdata` (`npm run build:local` / `preview:local`): production-сборка на выгрузке
 * FoxCars из _import/ → dist-local/ (в .gitignore), preview отдаёт /__import — только для замеров
 * Lighthouse и показа локально. Обычный `build` → dist/: без /__import и без данных (фикстуры).
 * Имя режима продублировано в src/data/repo.ts (LOCAL_DATA_MODE).
 */
const LOCAL_DATA_MODE = 'localdata';

export default defineConfig(({ command, mode }) => {
  const localData = mode === LOCAL_DATA_MODE;
  // данные из _import грузятся в dev (кроме e2e на фикстурах) и в сборке build:local
  const env = loadEnv(mode, appDir, 'VITE_');
  const supabase = env['VITE_DATA_SOURCE'] === 'supabase';
  const usesImport =
    !supabase && (localData || (command === 'serve' && process.env['VITE_DATA_SOURCE'] !== 'fixtures'));
  return catalogViteConfig({
    appDir,
    plugins: [
      react(),
      tailwindcss(),
      htmlI18nPlugin(),
      splashPlugin(path.join(appDir, 'src')),
      importDevServer(path.join(appDir, '_import'), { preview: localData }),
      preloadImportData(usesImport),
      // первая порция лотов — <link rel="preload"> в index.html; адрес строит тот же модуль, что и приложение
      supabasePreload({
        url: supabase ? env['VITE_SUPABASE_URL'] : undefined,
        key: env['VITE_SUPABASE_PUBLISHABLE_KEY'],
        firstPageUrl: (origin, key) => carsPageUrl(origin, key),
      }),
      tmaDevkitMock(process.env['TMA_DEVKIT']),
    ],
    define: localData ? { 'import.meta.env.VITE_DATA_SOURCE': JSON.stringify('local') } : {},
    outDir: localData ? 'dist-local' : 'dist',
    previewPort: localData ? 4174 : 4173,
  });
});
