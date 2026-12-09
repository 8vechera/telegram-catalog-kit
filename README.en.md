# Telegram Catalog Kit

A product catalog built as a Telegram Mini App: a shared core plus apps for specific businesses.
The same code also runs as a regular website. This repo holds two apps on one core.

| App | Demo | What it is |
|---|---|---|
| **FoxCars** | https://8vechera.github.io/foxcars-demo/ | Cars from US insurance auctions, 50 lots from a live database. English interface |
| **Tbilisi rentals** | https://8vechera.github.io/tbilisi-demo/ · bot [@FlatInTbilisiTestBot](https://t.me/FlatInTbilisiTestBot) | Flats for rent: EN / RU / KA, prices in USD and GEL, a map, viewing requests through a bot |

**Contact:** Telegram [@nemartynovv](https://t.me/nemartynovv).

[Русская версия](README.md)

> **Spec work.** Both apps were built on my own initiative, to show what such a catalog could look like.
> FoxCars uses data from the public Telegram channel of FoxCars. The flats come from the public Telegram channel
> of a rental agency in Tbilisi, and its watermark is on the photos. Neither FoxCars nor the agency is a client
> or affiliated with this project, and the names belong to their owners. The app shows none of the agency's
> contacts: requests sent from the demo reach me, not the agent.

## FoxCars

| Splash | Catalog | Filters | Car |
|---|---|---|---|
| <img src="docs/screenshots/01-splash.png" width="200" alt="Splash screen with the logo"> | <img src="docs/screenshots/02-catalog.png" width="200" alt="Catalog"> | <img src="docs/screenshots/03-filters.png" width="200" alt="Filter sheet"> | <img src="docs/screenshots/04-car.png" width="200" alt="Car page"> |

- **Filters with counts.** Make, then model; body type, price, year, mileage, title type, damage (grouped:
  body, mechanical, water and fire, theft), engine, transmission, state, Run & Drive, upcoming auctions only.
  Every option shows how many cars remain if you pick it. Search by model or VIN, six sort orders.
- **Filters live in the URL.** A filtered view can be shared as a link, and Back restores the previous
  selection.
- **Car page.** Swipeable gallery with a fullscreen viewer, specs, Share, a link to the channel post, and
  "Contact a manager" with a prefilled message about the lot.
- **Telegram.** Fullscreen on phones, theme taken from Telegram, the native Back button works.
  `t.me/<bot>/<app>?startapp=car_<id>` opens a specific car directly.
- **Fast first screen.** An animated splash covers loading. The first database request starts from the HTML,
  before the JavaScript has loaded.
- **Bot.** On /start it sends a button that opens the catalog (a Supabase Edge Function behind a webhook).
- **Languages.** The interface is in English, all strings live in dictionaries, and the Russian dictionary is
  complete.

## Tbilisi rentals

| Catalog (EN) | Map (RU) | Flat (KA) | Request in Telegram |
|---|---|---|---|
| <img src="docs/screenshots/tbilisi-01-catalog.png" width="200" alt="Catalog of flats"> | <img src="docs/screenshots/tbilisi-02-map.png" width="200" alt="Map with price markers"> | <img src="docs/screenshots/tbilisi-03-listing.png" width="200" alt="Flat page in Georgian"> | <img src="docs/screenshots/tbilisi-04-request.png" width="200" alt="Viewing request in the Mini App"> |

- **Three languages.** English, Russian and Georgian, switched in the header. Inside Telegram the default comes
  from the user's profile. Georgian has its own font; numbers and dates follow the locale.
- **USD and GEL.** Prices are stored in US dollars and shown next to the lari amount at the National Bank of
  Georgia rate. The rate is refreshed once a day inside the database (pg_cron); the site only reads it.
- **Filters.** District, price (slider in dollars or lari), bedrooms, area, floor, new renovation, pets
  allowed, no commission, and search by district, street or listing number. The most used filters are chips
  above the list. Counts and URL state work as in FoxCars: that is the core.
- **Map.** MapLibre GL with OpenFreeMap tiles, no API key. Markers show the price and merge into clusters when
  they overlap on screen. Several flats in one building open as cards. When the building was not found, the
  flat gets an "approximately here" circle instead of a point. "Search this area" turns the visible part of the
  map into a filter. The flat page has a mini map. The map library (about 300 KB gzipped) loads only when the
  map is opened.
- **Viewing request.** In the Mini App: a contact (your own @username by default, or a phone number), reply via
  Telegram or WhatsApp, a prefilled comment, a move-in date. An Edge Function verifies the Telegram signature
  (initData), stores the request for 90 days under rate limits (checked and written in one locked database
  call, so parallel requests cannot slip past them) and sends the agent a Telegram message with an
  "Open the flat" button. Outside Telegram there is no form: the button opens the bot right on that flat.
- **Bot.** Answers /start in the user's language with a catalog button. `t.me/<bot>?startapp=<id>` opens a
  specific flat.
- **Import.** Python: channel post → hashtags and facts → coordinates (a Google Maps link, a manual point, or the
  district centre with a circle) → WebP photos at 400/1080 without EXIF → Supabase. Every text is checked for
  contacts (usernames, links, phone numbers), so none of them reach the app's data.

## How it is built

| Folder | What is inside |
|---|---|
| [`packages/core`](packages/core/README.md) | Domain-free core: Telegram WebApp, config-driven filters with honest facet counts, URL state, components (bottom sheets, gallery, chips), Supabase data without the SDK, i18n, shared Vite config |
| [`apps/foxcars`](apps/foxcars) | FoxCars: filter config, car card and page, logo and splash, bot |
| [`apps/foxcars/tools`](apps/foxcars/tools/README.md) | FoxCars import in Python: channel post → template parser → body type from VIN (NHTSA vPIC) → WebP photos at 400/1080 → Supabase |
| [`apps/tbilisi`](apps/tbilisi) | Rentals: filters, map, flat page, request form; Edge Functions `tbilisi-lead` (requests) and `tbilisi-bot` (bot webhook) in `supabase/functions` |
| [`apps/tbilisi/tools`](apps/tbilisi/tools/README.md) | Rentals import in Python: channel export → site rows and translations → photos → Supabase |

- **Database:** Supabase (Postgres, Storage, Edge Functions). Both apps share one project, each with its own
  tables, policies and storage. RLS is on for every table; anonymous users read published rows only. The
  requests table is fully closed to the site and only the function writes to it. The frontend gets the
  publishable key only.
- **Data format:** [FoxCars](apps/foxcars/DATA-CONTRACT.md) (JSON Schema in `apps/foxcars/schema/`),
  [rentals](apps/tbilisi/DATA-CONTRACT.md) (section 9 covers requests). Both in Russian.
- **Core:** [packages/core/README.md](packages/core/README.md) (in Russian).

Code comments and internal docs are in Russian.

## Stack

React 19, TypeScript 6, Vite 8, TanStack Router and Query, Tailwind CSS 4, Zod 4, i18next, MapLibre GL ·
Supabase (Postgres, PostgREST, Storage, Edge Functions on Deno, pg_cron) · Python 3.12+ (uv, Telethon, Pillow) ·
Vitest, Playwright, pytest · GitHub Pages.

## Tests and checks

- 338 unit tests (core 98, FoxCars 117, rentals 123 including the request and bot functions) and 207 import
  tests (pytest: 150 for FoxCars, 57 for rentals).
- Playwright e2e on phone and desktop viewports: 48 runs for FoxCars, 52 for rentals. They cover Mini App
  mode, check that the English FoxCars interface contains no Cyrillic letters, and send a request from the
  Mini App through the real Telegram SDK with a stubbed Telegram client.
- SQL access tests for both apps: what an anonymous user can and cannot see. For rentals they also check
  the request rate limit on the real database.
- The demo deploy scripts build the site, check the build for secrets and import data (for rentals also for the
  agency's contacts), and run a smoke test on that exact build in a browser, including as a Mini App. A failing build never reaches
  the site. The rentals bot deploy then checks itself: foreign requests are refused, and a signed test request
  goes through (and is deleted afterwards).

## Running it

Requires Node.js 24+. Without a database both apps show made-up data.

```bash
npm ci
npm run dev              # FoxCars, http://localhost:5173
npm run dev:tbilisi      # rentals
npm run check            # types + lint + unit tests for the whole repo
npm run build            # FoxCars build; rentals: npm run build:tbilisi
npm run test:e2e         # Playwright in the system Microsoft Edge; rentals: npm run test:e2e:tbilisi
```

Import and its tests: `cd apps/foxcars/tools && uv run pytest`, `cd apps/tbilisi/tools && uv run pytest`.

## License

The code is published for review as a portfolio piece. No license to use it is granted.
