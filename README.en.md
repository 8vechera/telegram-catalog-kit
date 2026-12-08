# Telegram Catalog Kit

A product catalog built as a Telegram Mini App: a shared core plus an app for a specific business.
The same code also runs as a regular website.

**Demo:** https://8vechera.github.io/foxcars-demo/. A catalog of cars from US insurance auctions,
50 lots from a live database.

**Contact:** Telegram [@nemartynovv](https://t.me/nemartynovv).

[Русская версия](README.md)

> **Spec work.** Built on my own initiative from the public Telegram channel of FoxCars, to show what their
> catalog could look like. FoxCars is not a client and is not affiliated with this project. The brand name
> belongs to its owner.

| Splash | Catalog | Filters | Car |
|---|---|---|---|
| <img src="docs/screenshots/01-splash.png" width="200" alt="Splash screen with the logo"> | <img src="docs/screenshots/02-catalog.png" width="200" alt="Catalog"> | <img src="docs/screenshots/03-filters.png" width="200" alt="Filter sheet"> | <img src="docs/screenshots/04-car.png" width="200" alt="Car page"> |

## Features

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

## How it is built

| Folder | What is inside |
|---|---|
| [`packages/core`](packages/core/README.md) | Domain-free core: Telegram WebApp, config-driven filters with honest facet counts, URL state, components (bottom sheets, gallery, chips), Supabase data without the SDK, i18n, shared Vite config |
| [`apps/foxcars`](apps/foxcars) | The app: filter config, car card and page, logo and splash, bot |
| [`apps/foxcars/tools`](apps/foxcars/tools/README.md) | Python import: channel post → template parser → body type from VIN (NHTSA vPIC) → WebP photos at 400/1080 → Supabase |

- **Database:** Supabase (Postgres, Storage). RLS on every table; anonymous users read published lots only.
  The frontend gets the publishable key only, and the secret key stays on the machine that runs the import.
- **Data format:** [apps/foxcars/DATA-CONTRACT.md](apps/foxcars/DATA-CONTRACT.md) (in Russian), JSON Schema
  in `apps/foxcars/schema/`.
- **Core:** [packages/core/README.md](packages/core/README.md) (in Russian). A second app on the same core
  (apartment rentals, EN/RU/KA) is in progress and will be added here later.

Code comments and internal docs are in Russian.

## Stack

React 19, TypeScript 6, Vite 8, TanStack Router and Query, Tailwind CSS 4, Zod 4, i18next ·
Supabase (Postgres, PostgREST, Storage, Edge Functions) · Python 3.12+ (uv, Telethon, Pillow) ·
Vitest, Playwright, pytest · GitHub Pages.

## Tests and checks

- 210 unit tests (core and app), 150 import tests (pytest), 24 Playwright e2e scenarios on phone and
  desktop viewports (the filter sheet is tested on phone, the sidebar on desktop). They cover Mini App mode
  and check that the English interface contains no Cyrillic letters.
- An SQL access test: what an anonymous user can and cannot see.
- The demo deploy script builds the site, checks the build for secrets and import data, and runs a smoke test
  on that exact build in a browser. A failing build never reaches the site.

## Running it

Requires Node.js 24+.

```bash
npm ci
npm run dev        # http://localhost:5173, no database needed: made-up cars
npm run check      # types + lint + unit tests
npm run build      # build with made-up cars
npm run test:e2e   # Playwright in the system Microsoft Edge
```

Import and its tests: `cd apps/foxcars/tools && uv run pytest`.

## License

The code is published for review as a portfolio piece. No license to use it is granted.
