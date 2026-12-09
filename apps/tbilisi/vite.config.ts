import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {
  catalogViteConfig,
  htmlI18nPlugin,
  normalizeDriveLetter,
  supabasePreload,
  tmaDevkitMock,
} from '@catalog-kit/core/vite';
import { defineConfig, loadEnv } from 'vite';
import { listingsPageUrl, readSupabaseEnv } from './src/data/supabase-config.ts';
import { en } from './src/i18n/en.ts';
import { importDevServer, readDevBrand } from './vite/import-server.ts';

/**
 * Папка приложения — с ЗАГЛАВНОЙ буквой диска (Windows): запуск из «c:\…» клал библиотеки ядра в бандл дважды
 * (история — в @catalog-kit/core/vite). Корень и resolve.dedupe — в catalogViteConfig, здесь — тот же путь для своих
 * плагинов и .env.
 */
const appDir = normalizeDriveLetter(import.meta.dirname);
const importDir = path.join(appDir, '_import');

export default defineConfig(async ({ command, mode }) => {
  // loadEnv берёт и process.env (VITE_DATA_SOURCE=fixtures у e2e), и файлы .env*
  const env = loadEnv(mode, appDir, 'VITE_');
  const source = env['VITE_DATA_SOURCE'];
  const supabase = source === 'supabase' ? readSupabaseEnv(env) : null;
  // выгрузка _import — только dev-сервер и только для источника local (по умолчанию); сборка о ней не знает
  const usesImport = command === 'serve' && source !== 'fixtures' && source !== 'supabase';

  // dev на выгрузке: в шапке — название и аватар канала (из _import, не из git), если не заданы явно
  const define: Record<string, string> = {};
  if (usesImport) {
    const brand = await readDevBrand(importDir);
    if (brand.name && !env['VITE_BRAND_NAME']) define['import.meta.env.VITE_BRAND_NAME'] = JSON.stringify(brand.name);
    if (brand.avatar && !env['VITE_BRAND_AVATAR']) define['import.meta.env.VITE_BRAND_AVATAR'] = JSON.stringify(brand.avatar);
  }

  return catalogViteConfig({
    appDir,
    plugins: [
      react(),
      tailwindcss(),
      // index.html собирается на языке по умолчанию (en); дальше <html lang> и тексты ведёт приложение
      htmlI18nPlugin({ lang: 'en', dict: en }),
      importDevServer(importDir, usesImport),
      // первая порция объявлений — <link rel="preload"> в index.html; адрес строит тот же модуль, что и приложение
      supabasePreload({
        url: supabase?.url,
        key: supabase?.key,
        firstPageUrl: (origin, key) => listingsPageUrl(origin, key),
      }),
      tmaDevkitMock(process.env['TMA_DEVKIT']),
    ],
    define,
    port: 5175,
    previewPort: 4175,
  });
});
