# Codeline Agent Instructions

Run tests with a maximum concurrency of 1.
After a failure, run only the failing file/test name.

## Example Data and SQLite

- Seed example data deterministically through a repository-owned script or command using checked-in fixture data. Do not use one-off SQL, manual inserts, or undocumented local data generation as a substitute.
- The API owns the embedded SQLite file at `data/db.sqlite`; use the repository-owned `db:reset-seed` workflow for resets and deterministic fixture data.
- Inspect Solid Router internals in `/home/david/opensource/solid-router` when needed.
- Authworks `ssotest` browser verification uses private `E2E_STAFF_EMAIL`/`E2E_STAFF_PASSWORD` from ignored `.env`, with account source metadata under `~/leo/contentoren-server/zitadel`; never print/commit credentials.

## solid-ui

- The library code is copied into this repo at `./ui`.
- Treat `./ui` as a read-only copy. App-specific UI stays under `src/ui`.
- Import library components via `#ui/...`.
- Before implementing new UI, inspect and reuse available generic components in `./ui`.

## Local Source Lookup

Consult these local checkouts instead of fetching GitHub files one by one:

- `~/opensource/pi-web`
- `../result`
- `../utils`
- `~/opensource/zero`
- `~/opensource/tanstack-ai`
- `~/opensource/markdown`
