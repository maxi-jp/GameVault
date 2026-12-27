# Database Schema & Microsoft Access Migration Guide

This document describes the PostgreSQL schema defined in [apps/api/src/db/schema.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/api/src/db/schema.ts), the dual PGlite/PostgreSQL client in [apps/api/src/db/client.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/api/src/db/client.ts), and the automated migration pipeline from [Videojuegos.accdb](file:///c:/Users/mmira/Dev/videogames_db/Videojuegos.accdb).

---

## 1. Legacy Access (`.accdb`) to PostgreSQL Table Mapping

All 20 tables from `Videojuegos.accdb` are mapped 1:1 into strongly-typed PostgreSQL tables, preserving original primary keys (`id`) so foreign keys remain 100% intact and re-imports are idempotent.

| Legacy Access Table | Legacy Rows | PostgreSQL Table | Scope | Key Transformations & Notes |
| :--- | :---: | :--- | :--- | :--- |
| *(New)* | 1 | `users` | Per-User | Primary collector seeded as `id = 1` (`username: "mmira"`) |
| `Compañia` | 63 | `companies` | Shared | Cleans `#http://...#` Access hyperlink wrappers into plain URLs |
| `Desarroladora` | 292 | `developers` | Shared | Fixes legacy table name spelling; cleans `#http://...#` URLs |
| `Plataforma` | 38 | `platforms` | Shared | Splits `Lanzamiento` into `release_date_jp`, `release_date_us`, `release_date_eu` (legacy `Lanzamiento` mapped to `release_date_eu`) |
| `Generos` | 75 | `genres` | Shared | `Abreviatura` -> `code`; `Nombre` -> `name_es`; seeded English translation -> `name_en` |
| `Estado` | 7 | `conditions` | Shared | Bilingual `name_es` / `name_en` + numeric `grade_order` (`1` = Nuevo precintado .. `7` = Muy mal) |
| `Mercado` | 9 | `markets` | Shared | `code` (`PAL-ESP`, `PAL-UK`, `USA`, `JP`, etc.) + bilingual `name_es` / `name_en` + `region_group` |
| `Tienda` | 53 | `stores` | Shared + User | Cleans `#http://...#` URLs; adds `is_digital` flag for digital marketplace filtering |
| `Serie` | 337 | `series` | Shared + User | Adds `localized_names` (`JSONB`) |
| `Videojuego` | 2,565 | `games` | Shared + User | Adds `localized_titles` (`JSONB`), splits `Lanzamiento` into `release_date_jp`, `release_date_us`, `release_date_eu`, maps `Diminutivo` -> `short_code` |
| *(New)* | 0 | `user_game_overrides` | Per-User | Unique `(user_id, game_id)` override row for custom titles, short codes, genres, series, cover URLs, and regional launch dates |
| *(New)* | 0 | `catalog_barcodes` | Shared | Global EAN/UPC -> `(game_id, platform_id, market_id)` registry |
| `TiposFiguraNFC` | 3 | `nfc_figure_types` | Shared | Amiibo, Disney Infinity, LEGO Dimensions |
| `SerieFiguraNFC` | 31 | `nfc_figure_series` | Shared | Linked to `nfc_figure_types` and `companies` |
| `EntradaVideojuego` | 4,027 | `game_entries` | Per-User | Maps `EdicionEspecial` -> `is_special_edition` (Collector's Edition), `Familia` -> `is_family_shared` (`196` rows); adds `ownership_type` (`physical`/`digital`/`subscription`) and `image_url` |
| `EntradaPlataforma` | 176 | `platform_entries` | Per-User | Hardware console units owned |
| `Mandos` | 229 | `controller_entries` | Per-User | Maps `Incluido con consola` -> `included_with_console` |
| `Accesorios` | 84 | `accessory_entries` | Per-User | Maps `Incluido con consola` -> `included_with_console` |
| `ConsolaEmuladora` | 14 | `emulation_console_entries` | Per-User | Dedicated emulation handhelds table (no `platform_id` or `condition_id`) |
| `Figura NFC` | 261 | `nfc_figure_entries` | Per-User | Maps `Familia` -> `is_family_shared` (`124` rows); linked to `type_id`, `series_id`, `game_id` |
| `Steelbooks` | 86 | `steelbook_entries` | Per-User | Maps `ConJuego` -> `included_with_game` |
| `Guia` | 99 | `guide_entries` | Per-User | Maps `Idioma` -> `language_raw` + normalized ISO `language_code` (`es`, `en`, etc.) |
| `Libro de Arte` | 83 | `artbook_entries` | Per-User | Maps `Título` -> `title`, `Juego` -> `game_id` |
| *(New)* | 0 | `wanted_games` | Per-User | Searched/wanted games tracker (`name`, `platform_id`, `max_price`, `game_id`, `purchased_game_entry_id`, `added_date`) |
| *(New)* | 0 | `stash_games` | Per-User | Lightweight Digital Stash for low-priority/freebie digital games (`title`, `store_id`, `platform_id`, `external_app_id`, `notes`, `added_date`) kept outside the main catalog |
| *(New)* | 0 | `game_playlogs` | Per-User | Backlog & playthrough tracker (`status`, `added_date`, `started_date`, `finished_date`, `hours_played`, `score` `0.0–10.0`, `comments`, `sort_order`) |
| *(New)* | 0 | `hall_of_fame` | Per-User | Curated Hall of Fame showcase referencing `game_entries(id)` (`ON DELETE CASCADE`) with `reason` and `sort_order` |
| *(New)* | 0 | `processed_mutations` | Per-User | Idempotency log (`client_mutation_id`) for offline mutation sync |

---

## 2. Regional Launch Dates (`JP` / `USA` / `EU`)

Both `platforms` and `games` (as well as `user_game_overrides`) store three separate ISO date strings (`YYYY-MM-DD`):
- `releaseDateJp` (`release_date_jp`)
- `releaseDateUs` (`release_date_us`)
- `releaseDateEu` (`release_date_eu`)

Because the dates recorded in `Videojuegos.accdb` (such as NES `1986-09-01` and PS3 `2007-03-23`) reflect European release dates, the importer maps legacy `Lanzamiento` values to `releaseDateEu`. The IGDB enrichment service ([metadata.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/api/src/routes/metadata.ts)) populates all three fields by inspecting IGDB region codes (`5` = Japan, `2` = North America, `1`/`8` = Europe/Worldwide).

---

## 3. Hybrid Global Catalog & Per-User Override Resolution

To allow multiple users to share the 2,565+ base catalog games while retaining complete freedom to customize titles, regional names, or release dates:
1. Base catalog rows live in `games` (`is_private = false` for global entries, or `is_private = true` + `created_by_user_id` for user-private entries).
2. When a user edits a game in the UI, `PUT /api/v1/catalog/games/:id/override` upserts a row in `user_game_overrides` keyed by `(user_id, game_id)`.
3. `resolveEffectiveGame(game, override, locale)` in [catalog.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/api/src/routes/catalog.ts) merges `game.localizedTitles` with `override.localizedTitles` and selects the display title for the active locale (`es` or `en`).

---

## 4. Two-Stage Access Migration Pipeline

### Stage 1: PowerShell OLEDB Extraction ([scripts/export-access-to-json.ps1](file:///c:/Users/mmira/Dev/videogames_db/scripts/export-access-to-json.ps1))
- Connects to `Videojuegos.accdb` via `Provider=Microsoft.ACE.OLEDB.12.0`.
- Reads all 20 tables ordered by `Id`, formats `DateTime` columns to `yyyy-MM-dd`, converts `DBNull` to `null`, and writes UTF-8 JSON files (without BOM) to `apps/api/data/access-export/*.json`.

### Stage 2: Drizzle PostgreSQL Importer ([apps/api/src/scripts/import-access.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/api/src/scripts/import-access.ts))
- Reads `apps/api/data/access-export/*.json`.
- Inserts rows in chunks of 250 using `.onConflictDoNothing()` for idempotency.
- Strips `#...#` wrappers from Access hyperlink fields (`Compañia.Web`, `Desarroladora.Web`, `Tienda.Web`).
- Resets PostgreSQL `SERIAL` sequences via `setval(pg_get_serial_sequence(...), MAX(id), true)` so subsequent `POST` requests auto-increment cleanly from the highest imported Access `Id`.

---

## 5. Reverse Sync Pipeline (PostgreSQL/PGlite → `Videojuegos.accdb`)

To push new or updated records from the app back into `Videojuegos.accdb` (make sure Microsoft Access is closed first):

### Stage 1: Export App DB to Access JSON ([apps/api/src/scripts/export-to-access.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/api/src/scripts/export-to-access.ts))
- Run `npm.cmd run db:export-to-access` (pass `--include-digital` if you also want non-physical `game_entries` exported; by default only `ownershipType === 'physical'` entries are exported, and app-only tables like `game_playlogs` and `coverUrl` are omitted).
- Writes mapped JSON files and a `manifest.json` summary to `apps/api/data/access-sync-out/`.

### Stage 2: PowerShell OLEDB Writer ([scripts/sync-json-to-access.ps1](file:///c:/Users/mmira/Dev/videogames_db/scripts/sync-json-to-access.ps1))
- Run `npm.cmd run db:sync-to-access` (supports `-DryRun` to preview without writing, and `-IncludeUpdates` to also update existing Access rows whose fields changed).
- Automatically creates a timestamped backup in `apps/api/data/backups/Videojuegos.accdb.bak-<timestamp>` before making any writes.
- Inserts new rows in dependency order (`Compañia` → `Desarroladora` → `Plataforma` → `Generos` → `Tienda` → `Serie` → `Videojuego` → `TiposFiguraNFC` → `SerieFiguraNFC` → collection entry tables) and remaps `SELECT @@IDENTITY` AutoNumber IDs for child foreign keys.
- **Collision & Error Logging**: If an incoming `Id` collides with a different record in Access, if a name already exists under another `Id`, or if an `INSERT`/`UPDATE` fails, the script **does not overwrite** the existing Access row and writes the full details (`table`, `appId`, `reason`, `appData`, `accessData`) to `apps/api/data/access-sync-out/collision-log-<timestamp>.json`.

---

## JSON Backup, Restore & Google Drive (Options -> Maintenance)

In addition to the Access sync pipeline, you can back up and restore the app directly via JSON files or Google Drive from **Options -> Maintenance**:

1. **Export database as JSON**: Downloads the catalog (`games` and all master lookup tables such as `platforms`, `stores`, `developers`, `companies`, `genres`, `series`, `nfcTypes`, `nfcSeries`, `conditions`, `markets`, `barcodes`).
2. **Export collection data as JSON**: Downloads all 9 collection categories (`games`, `platforms`, `controllers`, `accessories`, `emulation-consoles`, `nfc-figures`, `steelbooks`, `guides`, `artbooks`) plus `backlog`, `wanted`, and `hallOfFame`.
3. **Export all data as JSON**: Downloads a single unified `gamevault-full-backup` JSON (`videogames-all-data-YYYY-MM-DD.json`) containing both `database` and `collectionData`.
4. **Restore from JSON**: Click **Restore from JSON** to reveal the restore buttons:
   - **Restore all data from JSON** (`POST /api/v1/sync/restore-all`) restores both database and collection atomically in a single transaction.
   - Or restore separately by running **Restore database from JSON** (`POST /api/v1/sync/restore-database`) first (so foreign keys exist) and **Restore collection from JSON** (`POST /api/v1/sync/restore-collection`) second.
5. **Google Drive Backup & Restore**: Uses client-side Google Identity Services (`https://www.googleapis.com/auth/drive.file` scope) to upload full JSON backups to a `GameVault Backups` folder in your Google Drive and list/restore them via `/api/v1/sync/restore-all`. Configure your OAuth Client ID in the Options UI (`localStorage`) or via `VITE_GOOGLE_CLIENT_ID` in `apps/web/.env`.
6. **Testing safely**: Set `PGLITE_DATA_DIR` to a temporary directory (e.g. `$env:PGLITE_DATA_DIR = "$env:TEMP\gamevault-restore-test"`) before starting the API to test a full restore without touching `apps/api/data/pglite`. Remove the temp folder to reset, and clear `PGLITE_DATA_DIR` to return to your primary database.
