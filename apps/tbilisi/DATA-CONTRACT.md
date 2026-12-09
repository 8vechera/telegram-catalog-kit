# Контракт данных №3 Тбилиси: Supabase → фронт (P1)

Каталог квартир в **долгосрочную аренду** риелтора из Тбилиси (спек-работа). Фронт читает Supabase ключом
`sb_publishable_…` (роль `anon`) — три запроса PostgREST, всё остальное (фильтры, поиск, язык, GEL) — в браузере,
как у FoxCars (`apps/foxcars/src/data/supabase.ts`). Схема — [`supabase/migrations/`](supabase/migrations/),
загрузка — [`tools/`](tools/README.md) (`tbilisi_import.py prepare → push`). Этот файл — единственный источник для
zod-схемы фронта; поля и запросы ниже сверяет тест `tools/tests/test_contract.py`.

## 1. Запросы

`{URL}` = `SUPABASE_URL` (`https://<ref>.supabase.co`), ключ — `apikey: sb_publishable_…` в заголовке или
`&apikey=…` в адресе (так у FoxCars: тогда запрос совпадает с `<link rel="preload">`).

**Объявления** (опубликованные, новые сверху, фото по порядку; порции по 1000 — предел PostgREST):
```
GET {URL}/rest/v1/listings?select=id,deal_type,price_usd,bedrooms,area_m2,floor,floors_total,district,address,lat,lng,location_precision,location_radius_m,renovation,new_building,pets_allowed,parking,min_term_months,commission_pct,description,listed_at,listing_photos(position,path,w,h)&status=eq.published&order=listed_at.desc,id.desc&listing_photos.order=position.asc&limit=1000&offset=0
```
Строка `select` — ровно эта (в коде инструмента — `LISTING_SELECT`). `select=*` и любые другие колонки `listings`
**не работают** (права на уровне колонок → ошибка `permission denied`, HTTP 401/403): это нарочно, служебные поля
закрыты. `status=eq.published` можно не писать (RLS и так отдаёт только опубликованные), но с ним запрос попадает
в частичный индекс.

**Районы** (12 строк, справочник):
```
GET {URL}/rest/v1/districts?select=slug,parent_slug,name,lat,lng,sort_order&order=sort_order.asc,slug.asc
```

**Курс** (0 или 1 строка):
```
GET {URL}/rest/v1/fx_rates?select=rate_date,usd_gel&order=rate_date.desc&limit=1
```

## 2. `ListingRow` — строка `listings`

Все поля присутствуют всегда (ключ есть, значение может быть `null`, где сказано). Числа — JSON-числа
(`numeric` PostgREST отдаёт числом: `40`, `40.5`, `0`).

| Поле | Тип JSON | null | Значения / правило |
|---|---|---|---|
| `id` | integer | нет | Номер объекта риелтора (хэштег «#Объект123» → `123`), > 0, уникален. Подпись «№ 123», диплинк `startapp=123` |
| `deal_type` | string | нет | `"long_term_rent"` (сейчас у всех) \| `"daily_rent"` \| `"sale"` |
| `price_usd` | integer | нет | > 0. Смысл по `deal_type`: `long_term_rent` — $ в месяц, `daily_rent` — $ за ночь, `sale` — $ всего |
| `bedrooms` | integer | нет | 0..20, **спальни** (не комнаты); `0` = студия |
| `area_m2` | number | да | > 0, один знак после точки (`40`, `61.5`) |
| `floor` | integer | да | -3..100 (отрицательный — цоколь) |
| `floors_total` | integer | да | 1..100; если оба есть — `floor ≤ floors_total` |
| `district` | string | нет | `slug` из `districts` (`"saburtalo"`, `"vazha-pshavela"`, …) |
| `address` | `I18n` | нет | Улица и дом: `{"ru": "ул. Примерная 12", "en": "Primernaya St 12", "ka": "პრიმერნაიას ქ. 12"}` (пример выдуман). Номера дома может не быть (`"пр. Примерный"`) |
| `lat`, `lng` | number | нет | WGS84; всегда в пределах Грузии (lat 41.0..43.6, lng 39.9..46.8) |
| `location_precision` | string | нет | `"exact"` — метка в точке; `"approximate"` — **круг** радиусом `location_radius_m` вокруг `lat/lng`, точной метки не рисовать |
| `location_radius_m` | integer | да | `null` ⇔ `exact`; при `approximate` — 50..5000 |
| `renovation` | string | да | `"new"` новый ремонт · `"old"` старый ремонт · `"needs_repair"` требует ремонта · `"white_frame"` / `"black_frame"` / `"green_frame"` белый / чёрный / зелёный каркас (для продажи). `null` — в посте не сказано |
| `new_building` | boolean | да | `true` новостройка, `false` старый фонд, `null` — не сказано |
| `pets_allowed` | boolean | да | `null` — не сказано |
| `parking` | boolean | да | `null` — не сказано |
| `min_term_months` | integer | да | Минимальный срок аренды, 1..120 месяцев |
| `commission_pct` | number | да | Комиссия агентства, 0..100 (`0` → «без комиссии») |
| `description` | `I18n` | нет | Короткий нейтральный текст из фактов поста, без контактов |
| `listed_at` | string | нет | ISO 8601 со смещением, как отдаёт PostgREST: `"2026-11-18T13:18:23+00:00"` (бывают и доли секунды). Порядок каталога |
| `listing_photos` | `Photo[]` | нет | По `position` возрастанию (если запрос с `listing_photos.order=position.asc`; сортировать и на фронте не вредно). Обычно ≥ 1; пустой массив фронт переживает (заглушка) |

`I18n` = `{"ru": string, "en": string, "ka": string}` — у опубликованных строк **все три ключа есть, строки
непустые** (≤ 4000 символов; гарантирует CHECK в базе). Других ключей нет. Порядок ключей в JSON не гарантирован.
Язык интерфейса берёт `value[lang]`; запасной язык не нужен.

### `Photo`
| Поле | Тип | Правило |
|---|---|---|
| `position` | integer | 0..99; `0` — обложка |
| `path` | string | `"<id>/<NN>"`, напр. `"123/01"` (только цифры и `/`) |
| `w`, `h` | integer | Размер файла **-1080** в пикселях (для `aspect-ratio`). Ширина файла -400 = `min(400, w)` |

**Адреса фото** (бакет `listing-photos` публичный, ключ не нужен; список файлов закрыт):
```
{URL}/storage/v1/object/public/listing-photos/{path}-400.webp     карточки, превью
{URL}/storage/v1/object/public/listing-photos/{path}-1080.webp    галерея (ширина min(1080, исходная) — не растянуто)
```
Сегменты `path` — через `encodeURIComponent`, как `supabasePhotoUrl` у FoxCars. Кэш файлов — сутки.

## 3. `DistrictRow` — строка `districts`

| Поле | Тип | null | Правило |
|---|---|---|---|
| `slug` | string | нет | `^[a-z]+(-[a-z]+)*$`, ключ (`listings.district`) |
| `parent_slug` | string | да | Административный район для микрорайонов канала: `vazha-pshavela → saburtalo`, `sanzona → nadzaladevi`; у остальных `null` |
| `name` | `I18n` | нет | `{"ru": "Сабуртало", "en": "Saburtalo", "ka": "საბურთალო"}` |
| `lat`, `lng` | number | нет | Примерный центр (±1 км): «перелететь к району», центр круга у примерных адресов |
| `sort_order` | integer | нет | Порядок в фильтре; микрорайон идёт сразу за своим районом (30 Сабуртало → 31 Важа-Пшавела) |

Сейчас 12 строк: 10 административных районов Тбилиси (Мтацминда, Ваке, Сабуртало, Чугурети, Крцаниси, Исани,
Самгори, Дидубе, Надзаладеви, Глдани) + 2 микрорайона из хэштегов канала. В фильтре разумно показывать только
районы, где есть объявления (как фасеты FoxCars); фильтр по району с детьми — включать и детей.

## 4. `FxRateRow` — строка `fx_rates` и цена в лари

| Поле | Тип | Правило |
|---|---|---|
| `rate_date` | string | `"YYYY-MM-DD"` — день, на который действует официальный курс НБГ |
| `usd_gel` | number | Лари за 1 доллар, 4 знака: `2.5902` |

**GEL считает фронт:** `price_gel = Math.round(price_usd * usd_gel)` — целые лари, рядом с долларами и со знаком
«≈» (это пересчёт, договор в USD): `$500 · ≈ 1 295 ₾`. Курс — **последняя строка** (запрос выше). Нет строк или
запрос упал → показывать только USD. Подпись курса (по желанию): «курс НБГ на {rate_date}».

Первая строка засеяна миграцией: **2026-12-07 → 2.5902** (официальный курс НБГ, действовал 05–07.12.2026).
**Ежедневное обновление (P2, с 08.12) — внутри базы, без ключей снаружи:** задание pg_cron `tbilisi-fx-nbg`
(00:05 и 06:05 по Тбилиси; второй запуск — повтор) вызывает `public.tbilisi_refresh_fx_rate()` (миграция
`20261208180000_fx_daily.sql`, расширения `pg_cron` + `http`). Функция спрашивает
`https://nbg.gov.ge/gw/api/ct/monetarypolicy/currencies/en/json/?currencies=USD&date=<сегодня по Тбилиси>`, берёт
`rate / quantity` у USD и делает upsert `(rate_date = сегодня, usd_gel, fetched_at = now())`. С `&date=` — чтобы не
записать на сегодня курс завтрашнего дня (НБГ публикует его накануне, и запрос без даты вечером отдаёт уже его).
Отказ — не записывать: ответ не 200, нет USD, курс ещё не вступил в силу (`validFromDate` позже даты), скачок
больше 20 % к прошлому дню. Тогда в базе остаётся вчерашний курс, а фронт показывает его. Сайту функция недоступна
(EXECUTE отозван у anon / authenticated — проверяет `db-test`). Вызвать вручную (под `postgres`):
`select public.tbilisi_refresh_fx_rate();` или с датой `('2026-12-07')`. Как прошли запуски — `cron.job_run_details`.

## 5. TypeScript (набросок для zod)

```ts
type Lang = 'ru' | 'en' | 'ka';
type I18n = Record<Lang, string>;                       // все три, непустые

interface Photo { position: number; path: string; w: number; h: number }

interface ListingRow {
  id: number;
  deal_type: 'long_term_rent' | 'daily_rent' | 'sale';
  price_usd: number;                                   // int > 0
  bedrooms: number;                                    // int 0..20
  area_m2: number | null;
  floor: number | null;
  floors_total: number | null;
  district: string;                                    // DistrictRow.slug
  address: I18n;
  lat: number;
  lng: number;
  location_precision: 'exact' | 'approximate';
  location_radius_m: number | null;                    // null ⇔ exact
  renovation: 'new' | 'old' | 'needs_repair' | 'white_frame' | 'black_frame' | 'green_frame' | null;
  new_building: boolean | null;
  pets_allowed: boolean | null;
  parking: boolean | null;
  min_term_months: number | null;
  commission_pct: number | null;
  description: I18n;
  listed_at: string;                                   // ISO 8601 with offset
  listing_photos: Photo[];
}

interface DistrictRow { slug: string; parent_slug: string | null; name: I18n; lat: number; lng: number; sort_order: number }
interface FxRateRow { rate_date: string; usd_gel: number }
```

## 6. Локальные данные: `apps/tbilisi/_import/listings.json` (не в git)

Пишет `tbilisi_import.py prepare`; строки **ровно те же**, что отдаёт Supabase (фото уже по порядку):
```jsonc
{
  "schema_version": 1,
  "generated_at": "2026-12-07T16:38:21+00:00",
  "select": "id,deal_type,…,listing_photos(position,path,w,h)",   // = строка select из раздела 1
  "listings": [ /* ListingRow, listed_at desc, id desc */ ],
  "districts": [ /* DistrictRow, sort_order */ ]
}
```
Фото для локального режима: `_import/photos/{path}-400.webp` и `-1080.webp` (тот же `path`). Курса в файле нет —
локально взять `{ "rate_date": "2026-12-07", "usd_gel": 2.5902 }`. Рядом лежат `sources.json` (номер / дата / ссылка
поста — только для `push`, во фронт не идут) и `prepare_report.md`.

## 7. Что в базе есть, но фронту не отдаётся

`listings.status` (`draft` / `published` / `rented` / `archived`; аноним видит только `published`, колонку читать
может — для фильтра), `source_post_id`, `source_date`, `source_url` (ссылка на пост канала — спек-работа, канал
риелтора не раскрываем), `created_at`, `updated_at`. Контактов (@username, телефонов) в базе нет вовсе: `prepare`
отказывается писать текст с @, ссылками, хэштегами, телефонами, эмодзи и именами канала.

## 8. Данные сейчас (07.12.2026)

8 объявлений из канала (без «Сдано»), все `long_term_rent`, 1–2 спальни, `commission_pct = 0`, 52 фото. Ссылки «📍»
в постах — текстовый поиск Google Maps (`?api=1&query=<адрес>`), координат в них нет; без ручной точки — центр района
(круг 1000–1500 м). **С 08–09.12** точки заданы вручную (`location` в `_import/translations.json`) геокодингом OSM
Nominatim: **5 `exact`** (дом найден), **3 `approximate`, 600 м** (#749 — без номера дома, #755 — два дома №1 вне
Санзоны, #750 — дом №10 есть на обеих улицах Кикодзе); #749 и #755 стоят в одной точке → карта показывает их
карточками вбок. Точку точнее даст только метка риелтора.

## 9. Заявки (P3, с 09.12.2026): функция `tbilisi-lead` → таблица `tbilisi_leads` → чат риелтора

Сайт пишет заявку **не в базу**, а в Edge Function `POST https://<ref>.supabase.co/functions/v1/tbilisi-lead`
(адрес — `VITE_LEAD_URL`, сборка демо его задаёт). Принимается только из Mini App: подпись Telegram (`initData`) —
вместо входа. Тело (`src/features/listing/request.ts`, `LeadPayload`; проверка — `parseLeadBody` в `lead.ts`):

| Поле | Тип | Правило |
|---|---|---|
| `initData` | string | `Telegram.WebApp.initData` как есть; подпись токеном бота, не старше суток |
| `listingId` | number | квартира `published`; цена, адрес, район в сообщение — **из базы**, не из запроса |
| `contact` | string | телефон (`+` и 7–15 цифр) или `@username` Telegram |
| `replyVia` | `telegram` \| `whatsapp` | где риелтору ответить (кнопка формы); для `whatsapp` — только телефон |
| `comment` | string | до 1000 знаков, можно пусто |
| `moveIn` | `YYYY-MM-DD` \| `''` | не в прошлом |
| `lang` | `en` \| `ru` \| `ka` | язык интерфейса (сообщение риелтору — всегда по-русски) |

Ответы: `200 {ok:true}` — сообщение в чате; ошибки — `{error, field?}`: `400` поле, `401` нет/плохая подпись,
`403` чужой сайт (CORS: только `TBILISI_ALLOWED_ORIGINS`), `404` квартиры нет, `405`, `413` тело > 16 КБ,
`429` лимит (человек — 3 за 10 мин и 10 за сутки, все — 200 за сутки; см. ниже), `502` Telegram не принял сообщение,
`503` у функции нет секретов, `500`. Форма показывает понятный текст для `429`, `401`, `404` и «не удалось» для прочего.

**`tbilisi_leads`** (миграция `20261209120000_leads.sql`): заявка + `tg_user_id`, `tg_username`, `tg_name` (из
подписи), `sent_at` / `send_error` (доставка). RLS без политик, `anon` / `authenticated` — ни строки, ни права:
читает и пишет только функция (секретным ключом). Хранится **90 дней** (pg_cron `tbilisi-leads-cleanup`): в ней
телефоны. Телефон из Telegram (`requestContact`) не запрашиваем и не храним.

**Лимиты и запись — в базе, одним вызовом** (ревью безопасности 09.12, миграция `20261209210000_leads_submit.sql`):
функция зовёт `POST /rest/v1/rpc/tbilisi_submit_lead` с `{lead: {…строка…}}`; та под замком
(`pg_advisory_xact_lock`) считает заявки человека и общие за сутки и пишет строку → `id` или `null` (лимит, строка
не записана → `429`). Раньше функция считала по REST и потом писала — пачка параллельных запросов одного человека
проходила лимит целиком. Числа лимитов — только в SQL-функции (вызывающий свои передать не может). Вызвать её может
только `service_role`; у сайта нет прав ни на неё, ни на последовательность `id` — проверяет тест доступа, он же
проверяет сам лимит на настоящей базе (4-я заявка за 10 минут → `null`).
**Общий потолок 200 в сутки — сознательный тормоз:** без админки заявки сверх него риелтор всё равно бы не увидел,
поэтому их не принимаем (`429`), а не копим молча. Обойти его можно только многими аккаунтами Telegram. У заказчика
с админкой — копить заявки, а ограничивать только уведомления.

В сообщении риелтору: если клиент вписал чужой `@username` (не свой аккаунт из подписи) — пометка «⚠️ не аккаунт
отправителя»; из имени и комментария вырезаны невидимые символы (нулевой ширины, смена направления текста).

**Секреты функций** — только `TBILISI_*` (секреты Edge Functions общие на весь проект, рядом бот FoxCars):
`BOT_TOKEN`, `WEBHOOK_SECRET`, `LEADS_CHAT_ID`, `ALLOWED_ORIGINS`, `CATALOG_URL`, `BOT_USERNAME`. Пишет их и
выкладывает обе функции (`tbilisi-lead`, `tbilisi-bot`) `npm run deploy:bot -w @catalog-kit/tbilisi`
(`scripts/deploy-bot.ts`; `LEADS_CHAT_ID` обязателен — если пуст, скрипт покажет, кто писал боту /start, и
остановится: сам чат не выбирает).
