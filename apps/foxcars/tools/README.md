# FoxCars import tools

Pipeline that reads the public channel `@FoxCars_katalog` (**Telegram read-only**) and writes
`apps/foxcars/_import/` exactly as described in [`../DATA-CONTRACT.md`](../DATA-CONTRACT.md).
`_import/` is git-ignored: client data never goes into the repo.

## Commands (PowerShell, from the repo root)

```powershell
uv sync --project apps\foxcars\tools                      # once
uv run --directory apps\foxcars\tools pytest -q           # tests (offline, invented data)
uv run --project apps\foxcars\tools python -X utf8 apps\foxcars\tools\foxcars_import.py whoami
uv run --project apps\foxcars\tools python -X utf8 apps\foxcars\tools\foxcars_import.py inspect
uv run --project apps\foxcars\tools python -X utf8 apps\foxcars\tools\foxcars_import.py all
```

| Command | What it does |
|---|---|
| `whoami` | checks the session; prints name/username only |
| `inspect` | last ~900 posts: kinds per date, batch boundary (pause > `--gap-hours`, default 6 h) |
| `fetch` | last batch -> `raw_posts.jsonl`, `videos/<id>.mp4` (sequential, `.part` + replace, existing files of the right size are skipped), `channel/avatar.jpg`, `manifest.json`. `--from/--to` override the range |
| `frames` | video slides -> `photos/<id>/NN-400.webp`, `NN-1080.webp`, `frames.json`; `frames_summary.json` |
| `vin [--refresh]` | body type by the visible 11 VIN chars via NHTSA vPIC (free public US-gov API, no key; ~21 batch requests per 1000 lots) -> `vpic.json` cache. The only field not taken from the post text; a few crossovers coded as cars in the VIN are fixed by `CROSSOVER_MODELS` in `vpic.py` |
| `parse` | `cars.json` + `parse_report.md` (all variants met, flags, unknown lines); `body` (list) comes from the `vpic.json` cache (offline; no cache -> `body: []` + `body_unknown`) |
| `review --sample 20 --seed N` | `review.html` (open by double click): stratified sample (several flagged lots, then makes round-robin); post text with the parsed values highlighted, cover + 3 frames, field table with ✓/✗, comment, «Скопировать итог» -> `{post_id: {wrong_fields, comment, checked}}` |
| `all` | whoami -> fetch -> frames -> vin -> parse -> review |
| `db-migrate [--dry-run]` | Supabase: apply `apps/foxcars/supabase/migrations/*.sql` (each in a transaction; recorded in `supabase_migrations.schema_migrations`, the same table the Supabase CLI uses) |
| `db-test` | Supabase: access test `supabase/tests/access.sql` as `anon` and `authenticated` — read only published lots/photos, no writes, no bucket listing; runs in a transaction that is rolled back |
| `push [--from-date YYYY-MM-DD] [--prune] [--limit N] [--dry-run]` | Supabase: photos of lots with an auction on/after the date (default today) → bucket `car-photos` (8 parallel uploads; skips what `_import/supabase_objects.json` says is there), then rows → `cars` + `car_photos` (upsert). `--prune` deletes lots with earlier auctions (rows + files) to stay under 1 GB. Videos are not uploaded |
| `trim [--keep 50] [--photos 4] [--per-make 3] [--dry-run]` | Supabase: shrink the live demo (portfolio mode, 08.12.2026): keep `--keep` published lots — with a price and enough photos first, newest first, at most `--per-make` per make — and only their first `--photos` photos; everything else goes (photo rows → lot rows → files; the bucket is listed, so stray files go too). Local `_import/` is untouched: `push` restores the full set, then run `trim` again |

## Supabase secrets

`~/.secrets/foxcars.env`: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `SUPABASE_DB_URL` — the
**Session pooler** string (the direct `db.<ref>.supabase.co` host is IPv6-only on the free plan). `fcimport/supa.py`
never prints them: the DB password goes to psql via `PG*` env vars, keys only into the `apikey` header, every error
passes through `redact()`. psql comes from PostgreSQL 18 for Windows.

## Telegram safety

- Session `%USERPROFILE%\.secrets\telegram\foxcars-import.session`, keys from
  `%USERPROFILE%\.secrets\mniid-report.env`. Nothing secret is printed or written to `_import/`.
- `connect()` + `is_user_authorized()` only — never `start()`; `receive_updates=False`.
- `fcimport/readonly_guard.py` lets out only whitelisted reading requests (checked both in
  `client._call` and in `MTProtoSender.send`, which also covers other-DC and CDN senders); anything
  else raises `ReadOnlyViolation` before sending. `manifest.json` records allowed/blocked counts.
- `tests/test_no_write_calls.py` fails if the sources reference send/edit/delete/forward/mark-read
  APIs.

## Layout

`fcimport/`: `tg.py` (client), `readonly_guard.py`, `classify.py` (post kind, batch boundary),
`fetch.py`, `frames.py`, `parse.py` (pure parser), `states.py` (RU state -> code), `build.py`
(`cars.json`, report), `vpic.py` (VIN -> body), `review.py`, `cli.py`. Entry point: `foxcars_import.py`.
