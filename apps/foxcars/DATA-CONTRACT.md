# Контракт данных FoxCars: `_import/` и `cars.json` (P0–P1)

Источник — Telegram-канал `@FoxCars_katalog`: лоты страховых аукционов США, **один пост = один лот**,
текст строго по шаблону + **одно видео ~30 с** (слайд-шоу фото лота, ~1200×1256), фото в постах нет.
Плюс посты-дайджесты (жирный заголовок марки → строки «[год МАРКА МОДЕЛЬ](t.me/FoxCars_katalog/<id>) / **$цена**»)
и мелкие картинки-обложки дайджестов.

Шаблон поста-лота (пример выдуманный):
```
2021 TOYOTA CAMRY SE
Цена аукциона (Buy Now): $9 900. Комиссия аукциона, наша комиссия и доставка оплачиваются отдельно.
Пробег: 41 200 миль (фактический).
2,5 л · 203 л.с. · бензин · автомат · передний привод.

Комплектация: SE.
Run & Drive: заводится и передвигается. Ключ есть.
Подушки безопасности целы.
Повреждения: передняя часть, левая сторона.
Документ: SALVAGE (Texas); отметка BRANDED IF REBUILT.
Продавец: страховая компания.
Штат: Техас.
Дата аукциона: 3 декабря 2026.
VIN: 4T1G11AK0MU******

Все доступные опции и подробности об автомобиле предоставим по запросу.
```

## Раскладка `apps/foxcars/_import/` (в .gitignore — данные FoxCars в git НЕ попадают)
```
manifest.json                 канал (id, username, title, about, подписчики), fetched_at, диапазон постов, счётчики, ошибки
raw_posts.jsonl               по строке на сообщение: {post_id, date, edit_date, text, kind: lot|digest|other, media{...}}
channel/avatar.jpg
videos/<post_id>.mp4
photos/<post_id>/NN-400.webp  кадры из видео (NN = 01..), ширина 400
photos/<post_id>/NN-1080.webp ширина min(1080, исходная)
vpic.json                     кэш расшифровки VIN (NHTSA vPIC): {"<VIN11>|<год>": {BodyClass, Make, Model, …}}
cars.json                     результат разбора (ниже)
review.html                   страница ручной сверки (20 случайных лотов)
```
Dev-сервер фронта отдаёт эту папку по `/__import/…` (`vite serve`; JSON сжимается brotli/gzip). Для замеров
Lighthouse на реальных данных — `npm run build:local` (→ `dist-local/`, в .gitignore) + `npm run preview:local`:
только этот режим видит `/__import`. Обычный `build` → `dist/` без `/__import` и без данных (фикстуры).

## `cars.json`
```jsonc
{
  "schema_version": 1,
  "generated_at": "2026-12-02T01:00:00Z",
  "source": { "channel": "FoxCars_katalog", "from_post": 29600, "to_post": 30225 },
  "cars": [ /* Car */ ],
  "skipped": [ { "post_id": 123, "reason": "not a lot post" } ]
}
```

### Car
| Поле | Тип | Откуда / правило |
|---|---|---|
| `id` | string | `"fc-<post_id>"` |
| `source` | `{post_id:int, date:ISO, edit_date:ISO\|null, url:string}` | url = `https://t.me/FoxCars_katalog/<post_id>` |
| `title` | string | первая строка как есть |
| `year` | int | из заголовка |
| `make` | string | ВЕРХНИЙ регистр как в постах: `TOYOTA`, `MERCEDES-BENZ`, `LAND ROVER`, `ALFA ROMEO` (многословные марки — по списку); сверка с дайджестом |
| `model` | string | заголовок минус год, марка и хвост-комплектация: `CAMRY`, `XC90`, `ATLAS CROSS SPORT` |
| `trim` | string\|null | строка «Комплектация:» |
| `body` | `("sedan"\|"hatchback"\|"wagon"\|"crossover"\|"offroad"\|"coupe"\|"convertible"\|"pickup"\|"minivan"\|"van"\|"other")[]` | обычно один тип; Jeep Grand Cherokee — `["crossover","offroad"]` (`CROSSOVER_AND_OFFROAD`, решено на ревью 01.12); `[]` — неизвестно. **Не из поста** (в шаблоне кузова нет): первые 11 знаков VIN + год → NHTSA vPIC `BodyClass` (кэш `vpic.json`, шаг `vin`). vPIC зовёт всё «SUV» → `crossover`; `offroad` (внедорожник) = рамные (Wrangler, Bronco, 4Runner, GX, Navigator, Expedition, QX80…) + Land Rover Defender / Discovery / Range Rover / Range Rover Sport — список `OFFROAD_MODELS` в `tools/fcimport/vpic.py` (решено на ревью 01.12). Кроссоверы, закодированные в VIN как легковые (Rogue Sport, Lexus UX, Infiniti QX, Crown Signia), правятся списком `CROSSOVER_MODELS` в `tools/fcimport/vpic.py`. Нет расшифровки → `[]` + `body_unknown`; марка в VIN ≠ марке поста → флаг `vin_make_mismatch` |
| `price_usd` | int\|null | «Цена аукциона (Buy Now): $9 900» → 9900 |
| `mileage_mi` | int\|null | «Пробег: 41 200 миль» |
| `mileage_actual` | bool\|null | «(фактический)» → true, иная пометка → false, нет → null |
| `engine_l` | number\|null | «2,5 л» → 2.5 |
| `turbo` | bool\|null | «турбо» в строке двигателя → true, иначе false (если строка есть) |
| `power_hp` | int\|null | «203 л.с.» |
| `fuel` | `gasoline\|diesel\|hybrid\|plugin_hybrid\|electric\|flex\|other` \| null | бензин/дизель/гибрид/плагин-гибрид/электро… |
| `transmission` | `automatic\|manual\|cvt\|other` \| null | автомат/механика/вариатор |
| `drive` | `awd\|4wd\|fwd\|rwd` \| null | полный/передний/задний привод, 4WD. В пакете 29.11 канал пишет «полный привод» у всех 1058 лотов (даже у «JEEP COMPASS … FWD») — фильтра по приводу в каталоге нет |
| `run_drive` | `runs_drives\|starts\|no_start\|unknown` \| null | строка «Run & Drive:» |
| `run_drive_text` | string\|null | эта строка как есть (после «Run & Drive:») |
| `keys` | bool\|null | «Ключ есть» → true, «Ключа нет» → false |
| `airbags_deployed` | bool\|null | «сработали» → true, «целы» → false |
| `damage` | string[] | «Повреждения:» → части через запятую, по-русски как в посте |
| `title_type` | string\|null | «Документ: SALVAGE (Texas)…» → `SALVAGE` (как в посте: SALVAGE, CLEAR, MV-907A, …) |
| `title_state` | string\|null | `Texas` |
| `title_note` | string\|null | хвост после «;» (`отметка BRANDED IF REBUILT`) |
| `seller` | string\|null | «Продавец:» |
| `state` | string\|null | «Штат:» по-русски как в посте (`Техас`) |
| `state_code` | string\|null | двухбуквенный код США (`TX`) по словарю RU→код; не нашли → null + флаг |
| `auction_date` | `YYYY-MM-DD`\|null | «Дата аукциона: 3 декабря 2026» |
| `vin_masked` | string\|null | как в посте, со звёздочками (VIN частичный → НЕ уникален) |
| `media.video` | `{file, duration_s, w, h, size_bytes}`\|null | `file` относительно `_import/` |
| `media.photos` | `[{position:int, src:string, w:int, h:int}]` | `src` = `photos/<post_id>/NN` (без суффикса; суффиксы `-400.webp`, `-1080.webp`), position 0 = обложка |
| `flags` | string[] | всё сомнительное: `price_missing`, `make_digest_mismatch`, `unknown_line`, `state_code_unknown`, … |
| `raw_text` | string | полный текст поста (для сверки и поиска) |

**Правило: значения только из текста поста** (единственное исключение — `body`, из VIN). Не распознали →
`null` + флаг, никаких догадок. Статус «аукцион
прошёл» не хранится — фронт считает его из `auction_date`.

## Supabase (P2): `cars.json` → таблицы

Схема — [`supabase/migrations/`](supabase/migrations/), загрузка — `foxcars_import.py push` ([tools/README.md](tools/README.md)).

| cars.json | Supabase |
|---|---|
| `id`, поля лота (`title` … `raw_text`) | `public.cars`, те же имена и проверки (CHECK по перечислениям выше) |
| `source.{post_id,date,edit_date,url}` | `cars.source_post_id` (UNIQUE), `source_date`, `source_edit_date`, `source_url` |
| `media.photos[]` | `public.car_photos (car_id, position, path, w, h)`; `path` = `<post_id>/<NN>` без `photos/` |
| файлы `photos/<post_id>/NN-400.webp`, `-1080.webp` | публичный бакет `car-photos`: `<post_id>/<NN>-400.webp`, `-1080.webp` |
| `media.video` | не хранится (видео 2+ ГБ, лимит 1 ГБ): страница машины ведёт на пост в Telegram |
| — | `cars.status` (`published` видно всем; `draft`/`archived` — только service_role), `imported_at`, `updated_at` |

Доступ: ключ `sb_publishable_` (во фронте) → роль `anon`: только SELECT опубликованных лотов и их фото (RLS),
запись и список файлов закрыты — проверяет `foxcars_import.py db-test`. Пишет только импорт ключом `sb_secret_`.
В базу идут лоты с аукционом не раньше даты загрузки (`push --from-date`), прошедшие убирает `push --prune`.
