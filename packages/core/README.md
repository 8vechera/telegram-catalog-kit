# @catalog-kit/core

Общее ядро каталогов (FoxCars, Тбилиси). Правило двух: здесь только код без предметной специфики —
ни машин, ни квартир. Пакет не собирается отдельно: приложения импортируют исходники TS напрямую
(npm workspaces + `exports` → `src/*.ts`, `vite/*.ts`).

## Точки входа
| Импорт | Что внутри |
|---|---|
| `@catalog-kit/core` | `tg.ts` (Telegram WebApp с заглушками вне Telegram; `lockVerticalSwipes` — замок свайпа со счётчиком, `normalizeTelegramUsername`/`buildDirectMessageUrl`/`buildShareUrl` — ссылки t.me, `getTelegramLanguageCode` — язык пользователя, в том числе до загрузки SDK), `copyText` (буфер обмена с запасным путём), конфиг фильтров (`defineFilters`, `defineSorts`), движок в памяти (`filterItems`, `computeFacets` — честные фасеты, `sortItems`, `createMemoryCatalog`), URL-формат (`parseFlatSearch`/`stringifyFlatSearch`, схемы параметров на `zod/mini`), изменения состояния (`withFilter`, `withoutValue`, `withoutFilters`), форматирование по локали (`localeFormat`, `formatMoney`, `daysUntil`) |
| `@catalog-kit/core/react` | `AppHeader` (шапка: логотип по центру, Telegram во весь экран) + `HEADER_OFFSET`, `useToast`, `useAppLanguage`, `FilterPanel` (рисует фильтры по конфигу), `FilterSheet` / `BottomSheet` (нижний лист на `<dialog>`, содержимое — с первого открытия), `Gallery` (карусель scroll-snap + счётчик/точки/миниатюры + `Lightbox` со свайпом вниз), `ActiveChips`, `ProductGrid` + `EmptyState`/`ErrorState`, `SearchInput`, `SortSelect`, `RangeInput`, `CheckList`, `ToggleRow`, хуки `useTelegramBackButton` (стек: срабатывает только верхний обработчик), `useTelegramMainButton`, `useDisableVerticalSwipes`, `useNearViewport` (ленивая картинка у края экрана), `useMediaQuery` |
| `@catalog-kit/core/data` | Репозиторий каталога: `CatalogRepository`, `createMemoryRepo`, `createLazyRepo`, `PhotoSize`; проверка записей схемой zod: `validateItems`, `validateItemsChunked` |
| `@catalog-kit/core/supabase` | Supabase без SDK: `postgrestPageUrl`, `fetchAllPages`, `publicPhotoUrl`, `POSTGREST_PAGE`. Без импортов и без DOM — его читает и vite.config |
| `@catalog-kit/core/i18n` | `initI18n` (язык задан), `createAppI18n` (язык на лету: EN / RU / KA), `pickLanguage`, `matchLanguage`, `intlLocale` |
| `@catalog-kit/core/vite` | Конфиг Vite: `catalogViteConfig`, `normalizeDriveLetter`, `CORE_DEDUPE`; плагины `htmlI18nPlugin` / `localizeHtml`, `supabasePreload`, `tmaDevkitMock`. Только для vite.config.ts |
| `@catalog-kit/core/testing` | e2e-помощники без зависимости от Playwright: `visibleScriptWords`, `findScriptWords` |
| `@catalog-kit/core/theme.css` | Токены темы `--c-*` (светлая/тёмная, Telegram themeParams поверх) + `@theme` для Tailwind 4: `bg-page`, `bg-surface`, `text-fg`, `text-hint`, `border-line`, `bg-brand`, `text-brand-ink`, `text-on-brand`, …; отступы `--safe-top` / `--safe-bottom` / `--tg-controls`; шапка `.app-header*` |

## Сборка (Vite) — `@catalog-kit/core/vite`
Два урока зашиты в `catalogViteConfig`, их нельзя терять (оба раза сломанная prod-сборка в Telegram при зелёных e2e):
- `resolve.dedupe` — **все** библиотеки ядра (`CORE_DEDUPE`: react, react-dom, react-i18next, i18next, zod,
  @tanstack/react-query, @tanstack/react-router). 01.12 задвоился React, 02.12 — react-i18next. Новая библиотека
  в ядре → в `peerDependencies` ядра **и** в `CORE_DEDUPE` (тест `vite/vite.test.ts` сверяет одно с другим).
- корень приложения — с **заглавной** буквой диска (`normalizeDriveLetter`): сборка из `c:\…` клала библиотеку дважды.

```ts
// apps/<app>/vite.config.ts
import { catalogViteConfig, normalizeDriveLetter, supabasePreload, tmaDevkitMock } from '@catalog-kit/core/vite';
const appDir = normalizeDriveLetter(import.meta.dirname); // им же — свои пути и loadEnv
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, appDir, 'VITE_');
  return catalogViteConfig({
    appDir,
    plugins: [
      react(),
      tailwindcss(),
      htmlI18nPlugin({ lang: 'en', dict: en }),
      supabasePreload({ url: env['VITE_SUPABASE_URL'], key: env['VITE_SUPABASE_PUBLISHABLE_KEY'], firstPageUrl: listingsPageUrl }),
      tmaDevkitMock(process.env['TMA_DEVKIT']),
    ],
    // по желанию: define, outDir ('dist'), port (5173), previewPort (4173), dedupe (сверх CORE_DEDUPE)
  });
});
```
`catalogViteConfig` даёт ещё: `base: './'` (GitHub Pages из подпапки), `target: 'baseline-widely-available'`,
без sourcemap, dev-сервер не следит и не отдаёт `_import/`, `tools/`, сборки и отчёты тестов, `.env*`.
`react()` и `tailwindcss()` приложение передаёт само (ядро от плагинов сборки не зависит).

**Грабля:** Vite грузит импорты пакетов из vite.config прямо в Node (вычитание типов). Поэтому всё, что тянет
конфиг (`vite/*.ts`, `src/data/supabase.ts`): только стираемый TypeScript, относительные импорты — с `.ts`,
из `vite` — только `import type`. Файл приложения, который читает и конфиг, и приложение (адрес preload), импортирует
только `@catalog-kit/core/supabase`.

`htmlI18nPlugin({ lang, dict })` — метки в index.html: `{{lang}}` и `{{t:ключ}}` (нет строки — сборка падает).
Приложение с выбором языка собирает index.html на языке по умолчанию; дальше `<html lang>` ведёт i18n.

## Данные — `@catalog-kit/core/data` + `@catalog-kit/core/supabase`
Схема «все опубликованные записи одним заходом, фильтры в браузере» (быстрее RPC при ~1000 записей).

```ts
type ListingsRepository = CatalogRepository<Listing, ListingFilters, SortId, 'fixtures' | 'supabase'>;

const repo = createMemoryRepo(listings, {
  filters: listingFilters, sorts: listingSorts, getId: (l) => l.id, // типы фильтров/сортировок — из конфига
  source: 'supabase', demo: false, invalid: report.invalid.length,
  photoUrl: (src, size) => publicPhotoUrl(base, 'listing-photos', src, size), // <src>-400.webp / -1080.webp
  // videoUrl — по желанию (нет — null)
});
const lazy = createLazyRepo(() => import('./supabase').then((m) => m.loadSupabaseRepo(base, key)));
```
- `CatalogRepository<T, F, S, Source>`: `info()`, `search(filters, sort, {offset, limit})`, `byId(id)`, `facets(filters)`,
  `photoUrl(src, size: 400 | 1080)`, `videoUrl(file)`. `createLazyRepo` — грузит источник при первом обращении,
  ошибку не запоминает («Повторить» грузит заново).
- Выбор источника (`import.meta.env.VITE_DATA_SOURCE`) — **в приложении**: так сборщик вырезает ненужные
  ветки и чанки (в FoxCars — dev-выгрузку `_import` из prod-сборки).
- `validateItems(schema, raw, { getId, normalize? })` / `validateItemsChunked(…, { chunk: 200 })` — по одной записи,
  невалидные (`{ index, id, error }`) и дубли id — в отчёт `{ items, invalid, duplicates }`; порциями — с передышкой
  главному потоку. Схема — любая zod 4 (`zod` или `zod/mini`).
- PostgREST: `postgrestPageUrl(base, key, { from, select, filters, order, limit? }, offset)` — параметры в постоянном
  порядке, ключ publishable в адресе (`apikey=`), чтобы запрос совпал с `<link rel="preload">` из index.html.
  `fetchAllPages((offset) => url(offset))` — порции по 1000 голым `fetch(url)`, пока порция не короче 1000.
  Адрес первой порции строит **одна** функция приложения — её зовут и загрузчик, и `supabasePreload` в vite.config.

## Языки — `@catalog-kit/core/i18n`
```ts
// src/i18n/index.ts — до первого рендера
export const appI18n = createAppI18n({
  resources: { en, ru, ka },   // порядок ключей — порядок в переключателе
  fallback: 'en',              // нет строки / ничего не подошло
  storageKey: 'tbilisi.lang',  // выбор пользователя — в localStorage
  // telegram: true (по умолчанию) — язык из initDataUnsafe.user.language_code
});
```
- Язык при запуске: сохранённый выбор → язык Telegram (`ka`/`ru`/`en`, `ru-RU` → `ru`) → `fallback`. Язык Telegram
  читается и **до загрузки SDK** (index.html грузит его асинхронно): из `#tgWebAppData=…` или из sessionStorage SDK.
- `<html lang>` следует за языком; `appI18n.setLanguage('ka')` — переключить и запомнить; `appI18n.intlLocale()`.
- В компоненте: `const { language, languages, setLanguage, locale } = useAppLanguage(appI18n)` (перерисовка при смене).
- Фиксированный язык (FoxCars): `initI18n({ resources, fallback: 'en', language: 'en' })` — без Telegram,
  localStorage и переключателя (и их кода в бандле).
- Обе функции настраивают i18next одинаково: `nsSeparator: false` (двоеточие в ключах-значениях из базы),
  без экранирования (React экранирует сам), `returnNull: false`.

## Форматирование — `@catalog-kit/core`
```ts
const f = localeFormat(locale);       // 'en-US' | 'ru-RU' | 'ka-GE' (intlLocale(lang)); один объект на локаль
f.number(1234567);                    // «1,234,567» / «1 234 567»
f.decimal(2, 1, 2);                   // «2.0» / «2,0»
f.shortDate('2026-12-03');            // «Dec 3» / «3 дек» / «3 დეკ»
f.longDate('2026-12-03');             // «December 3, 2026» / «3 декабря 2026 г.» / «3 დეკემბერი, 2026»
formatMoney(230000, 'GEL', 'ka-GE');  // «230 000 ₾»; en-US: «₾230,000»; USD: «$85,000» / «85 000 $»
daysUntil('2026-12-05', '2026-12-03'); // 2
```
Символы валют — свои (`CURRENCY_SYMBOLS`: `$`, `₾`): Intl в `ru-RU` пишет лари буквой «ლ». Место символа и пробелы
(неразрывные) — по правилам локали.

## Шапка и уведомление — `@catalog-kit/core/react`
- `<AppHeader logo={<MyLogoLink />} left={…} right={…} />` — закреплена сверху; в Telegram во весь экран начинается
  под строкой состояния, а её строка = полоса кнопок Telegram «Закрыть» / «⋯», логотип — между ними. Логотипу дать
  класс `app-header-logo` (44 px, во весь экран — по высоте полосы кнопок). Липкие блоки под шапкой — `HEADER_OFFSET`.
  Telegram во весь экран включает `initTelegram({ fullscreen: true })`.
- `const toast = useToast(); … toast.show(t('copied')); … {toast.node}` — уведомление внизу, озвучивается скринридером.

## e2e — `@catalog-kit/core/testing`
```ts
expect(await visibleScriptWords(page, 'Cyrillic')).toEqual([]);              // английский интерфейс
expect(await visibleScriptWords(page, ['Cyrillic', 'Latin'])).toEqual([]);   // грузинский (осторожно с цифрами/брендами)
```
`findScriptWords(text, scripts)` — то же для строки. Письменности — Unicode (`\p{Script=…}`).

## Конфиг фильтров
```ts
const filters = defineFilters<Item>()([
  { id: 'q', kind: 'text', fields: ['title', 'model'], label: 'filters.q' },
  { id: 'make', kind: 'multi', field: 'make', label: 'filters.make' },
  { id: 'model', kind: 'multi', field: 'model', label: 'filters.model', dependsOn: 'make' },
  { id: 'price', kind: 'range', field: 'price_usd', label: 'filters.price', unit: 'units.usd' },
  { id: 'soon', kind: 'bool', field: 'date', label: 'filters.soon', match: { op: 'date_gte_today' } },
]);
```
`id` — ключ в URL, `field` — путь к полю записи (в P2 — колонка SQL), `label`/`unit`/`optionLabels` — ключи словаря.

Сортировки: `defineSorts<Item>()([{ id, field, dir, label }])`; `split: 'today'` — для даты «сначала ближайшие»:
даты ≥ сегодня по `dir`, затем прошедшие в обратном порядке, пустые — в конце.
Формат URL: `?make=TOYOTA,LEXUS&price=-15000&soon=1` (список через запятую, диапазон `мин-макс`, флаг `1`).

## Строки (i18n)
Компоненты ядра берут строки из словаря приложения (react-i18next, namespace по умолчанию) по ключам:
`core.from`, `core.to`, `core.resetAll`, `core.activeFilters`, `core.removeFilter` ({{label}}),
`core.showAll` ({{count}}), `core.showLess`, `core.searchInList`, `core.noOptions`,
`core.selectParentFirst` ({{parent}}), `core.close`, `core.clearSearch`, `core.retry`,
`core.emptyTitle`, `core.emptyText`, `core.errorTitle`, `core.errorText`,
галерея: `core.openPhoto` ({{n}}, {{total}}), `core.prevPhoto`, `core.nextPhoto`, `core.photoOf` ({{n}}, {{total}}),
`core.showPhoto` ({{n}}); чип поиска — `core.quoted` ({{q}}: «{{q}}» / “{{q}}”).
Пример — `apps/foxcars/src/i18n/ru.ts`, раздел `core`.

## Tailwind
Приложение должно сканировать исходники ядра: `@source '<путь>/packages/core/src';` (см. `apps/foxcars/src/styles/app.css`).
Сканер видит и комментарии: слово, совпадающее с утилитой (например, английское «таблица»), даёт лишний CSS во всех
приложениях — в коде ядра таких слов избегаем (поле PostgREST поэтому `from`).

## Проверки
`tsconfig.json` ядра — два проекта: `tsconfig.lib.json` (`src`, DOM) и `tsconfig.node.json` (`vite`, Node).
Тесты ядра — `src/**/*.test.ts` и `vite/**/*.test.ts` (vitest, окружение node).
