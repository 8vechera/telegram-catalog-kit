# Tbilisi import tools

Turns the channel export in `apps/tbilisi/_import/` (`lots.json` + `posts/<message_id>/NN.jpg`, made by
the export script in `_import/`) into exactly the rows the frontend reads ([`../DATA-CONTRACT.md`](../DATA-CONTRACT.md))
and loads them into Supabase. `_import/` is git-ignored: client data never goes into the repo.

## Commands (PowerShell, from the repo root)

```powershell
uv sync --project apps\tbilisi\tools                      # once
uv run --directory apps\tbilisi\tools pytest -q           # tests (offline, invented data)
uv run --project apps\tbilisi\tools python -X utf8 apps\tbilisi\tools\tbilisi_import.py prepare
uv run --project apps\tbilisi\tools python -X utf8 apps\tbilisi\tools\tbilisi_import.py push --dry-run
```

| Command | What it does |
|---|---|
| `prepare [--force-photos] [--no-resolve]` | `lots.json` + `translations.json` → `listings.json` (frontend rows + districts), `sources.json` (post id/date/url — only for `push`), `photos/<id>/NN-400.webp` + `NN-1080.webp` (width min(target, original), EXIF dropped; fresh files reused), `prepare_report.md`. Location: manual `location` in translations → coordinates in the Google Maps link (short `maps.app.goo.gl` links are resolved over HTTP and cached in `maplinks.json`; `--no-resolve` skips that) → district centre with an "approximate" circle. Every text is checked for contacts (@username, links, hashtags, phones, emojis, the channel's names from `channel/meta.json`). Any problem → nothing is written. Missing translation → `translations.todo.json` template |
| `db-migrate [--dry-run]` | Supabase: apply `apps/tbilisi/supabase/migrations/*.sql` (each in a transaction; recorded in `supabase_migrations.schema_migrations`, the table the Supabase CLI uses). `--dry-run` writes nothing; without secrets it lists the migrations offline |
| `db-test` | Supabase: `supabase/tests/access.sql` as `anon` and `authenticated` — only published listings (public columns), their photos, districts, fx; no writes, no bucket listing; constraint checks; one transaction, rolled back |
| `push [--dry-run] [--archive-missing] [--workers N]` | Supabase: photos → bucket `listing-photos` (skips files `supabase_objects.json` knows by sha256), then ONE psql transaction: listings upsert (status `published` on insert only; unchanged rows untouched), stale photo rows deleted, photo rows upsert; then files of pushed listings that are gone locally are deleted; then a check as the site (publishable key). Repeating it changes nothing. `--archive-missing`: published imported listings absent from the batch → `archived`. `--dry-run` needs no secrets: validates, counts, writes `_import/push.sql` |

Exit codes: `0` ok, `2` data error (prepare/push input), `3` Supabase/secrets error.

## `_import/translations.json` (written by hand, git-ignored)

```jsonc
{ "listings": { "123": {
    "address":     { "ru": "optional override of the post's address", "en": "…", "ka": "…" },
    "description": { "ru": "…", "en": "…", "ka": "…" },
    "location":    { "lat": 41.72, "lng": 44.75, "precision": "exact" }   // optional; "approximate" + "radius_m"
                                                                         // + optional "note" → prepare_report.md
} } }
```

The channel's map links are text searches (no coordinates), so the current lots got `location` by geocoding their
addresses with OSM Nominatim (08.12, one-off, ≤ 1 request/s): house found → `exact` (decided at review 09.12; the
geocoder's building, not the realtor's pin — 150 m circles before that); no house number, or an ambiguous address
(two streets with the name, house number outside the tagged neighbourhood) → `approximate`, 600 m.

## Supabase secrets

`~/.secrets/tbilisi.env` (override: env `TBILISI_SECRETS`): `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`
(`sb_publishable_…`), `SUPABASE_SECRET_KEY` (`sb_secret_…`), `SUPABASE_DB_URL` — the **Session pooler** string
(the direct `db.<ref>.supabase.co` host is IPv6-only on the free plan). Legacy JWT keys are refused. `tbimport/supa.py`
never prints values: the DB password goes to psql via `PG*` env vars, keys only into the `apikey` header, every error
passes through `redact()`. psql comes from PostgreSQL 18 for Windows.

Order on a new project: `db-migrate` → `db-test` → `push`.

## Layout

`tbimport/`: `paths.py` (files in `_import/`), `schema.py` (row shapes + checks = Python mirror of the migration),
`districts.py` (= the seed migration + hashtag aliases; a test keeps them equal), `gmaps.py` (coordinates from
Google Maps links), `facts.py` (hashtags → values), `photos.py` (webp), `prepare.py`, `supa.py`, `db.py`, `push.py`,
`cli.py`. Entry point: `tbilisi_import.py`.
