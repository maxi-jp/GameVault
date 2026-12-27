# GameVault (`videogames_db`) — Agent Architecture Guide

Monorepo (`npm` workspaces) for a bilingual (`ES`/`EN`), offline-first video game collection manager PWA and REST API backed by embedded PostgreSQL (`PGlite`).

## Workspace Layout

- `packages/shared` (`@videogames-db/shared`): Shared Zod schemas, enums (`COLLECTION_CATEGORIES`, `OWNERSHIP_TYPES`), and TypeScript types.
- `apps/api` (`@videogames-db/api`): Fastify v5 + Drizzle ORM + `@electric-sql/pglite` backend on port `3001` (also serves built `apps/web/dist` in single-port mode).
- `apps/web` (`@videogames-db/web`): React 19 + Vite + Tailwind v4 + Dexie.js PWA on port `5173`.

## Critical Architectural Invariants

### 1. Frontend Offline State & IndexedDB Contract (`apps/web`)
- **Not `useLiveQuery`**: `AppDataContext` (`apps/web/src/context/AppDataContext.tsx`) holds `catalogGames`, `gameEntries`, `lookups`, and `pendingMutationsCount` in React `useState`, populated by `loadFromIndexedDb()`.
- **Mandatory refresh after local writes**: Any component/modal that writes to `offlineDb` or calls `queueOrExecuteMutation(...)` **must** call `await loadFromIndexedDb()` (from `useAppData()`) immediately afterwards. Otherwise changes sit in IndexedDB invisibly until another action triggers `loadFromIndexedDb()`.
- **Modal effect dependencies**: Modals that navigate across `catalogGames` (like `CatalogEnrichmentModal.tsx`) must scope state resets to `currentGame?.id`, not the `currentGame` object reference, so saving and refreshing `catalogGames` does not wipe auxiliary UI state.

### 2. Offline Sync & Temporary Negative IDs (`apps/web/src/db/offline-db.ts`, `apps/api/src/routes/sync.ts`)
- **Push-before-Pull & Single-Flight Mutex**: `syncSnapshotFromServer()` **must** `await flushOfflineMutationQueue()` *before* `GET /api/v1/sync/snapshot` (pulling first would `clear()` + `bulkPut()` and wipe unpushed optimistic rows). `flushOfflineMutationQueue()` shares a module-level `flushInFlight` promise so `window.onLine`, manual sync, and `queueOrExecuteMutation()` never race, and deletes **only** `mutationQueue.bulkDelete(result.appliedIds)` (never `clear()`), followed by a snapshot pull to replace temporary IDs with real DB IDs.
- Offline creations in `apps/web/src/db/offline-db.ts` assign negative temporary IDs via `nextTempId()` and guard direct HTTP calls with `hasNegativeRefs(recordId, payload)` (do **not** gate writes on `navigator.onLine`, which can falsely report `false` over mobile Tailscale/VPN).
- `POST /api/v1/sync/push` processes mutations sequentially inside per-mutation transactions, maps temporary IDs to real PostgreSQL `serial` IDs using scoped maps (`tempGameIdMap`, `tempEntryIdMap`, `tempHofIdMap`, `tempPlaylogIdMap`, `tempWantedIdMap`, `tempStashIdMap`, `tempCollectionItemIdMap`, `tempEntityIdMap`), and throws into `failed[]` on unresolved negative IDs without `tempId` instead of silently falling back to `INSERT`.
- **Never write raw `*Id` fields in `sync.ts`**: Every foreign key and mutable record ID in every `sync/push` handler must go through `resolveGameId`, `resolveEntryId`, `resolveHofId`, `resolvePlaylogId`, `resolveWantedId`, `resolveStashId`, `resolveCollectionItemId`, or `resolveEntityId`, and pass through `assertNoNegativeIds(action, record)` before DB writes.
- **Idempotency**: Every mutation claims `clientMutationId` in `processed_mutations` (`onConflictDoNothing`).

### 3. Naming & Schema Conventions
- **Collection category keys**: `offline-db.ts` (`otherCategories`) and JSON collection exports use kebab-case `'emulation-consoles'` and `'nfc-figures'`, whereas `/api/v1/sync/snapshot` uses camelCase `emulationConsoles` and `nfcFigures`. `POST /api/v1/sync/restore-collection` must accept both.
- **Hybrid Catalog + User Overrides**: Master `games` rows are shared; user edits go to `user_game_overrides` (`PUT /api/v1/catalog/games/:id/override`), merged at query/snapshot time.
- **Hall of Fame**: `hall_of_fame.game_entry_id` references `game_entries.id` (an owned copy in the collection, not `games.id`).
- **Wanted Games**: `wanted_games.purchased_game_entry_id` references `game_entries.id` (`ON DELETE SET NULL`). Marking a wanted game as purchased updates this column instead of deleting the row; `UPSERT_WANTED_GAME` in `sync.ts` must resolve it via `resolveEntryId`.
- **Barcode Re-linking**: `POST /api/v1/metadata/barcode` and `LINK_BARCODE` in `sync.ts` upsert on `catalog_barcodes.barcode` so **Reset code** reassignments persist online and offline.
- **Stores digital filter**: `stores.is_digital` (`boolean`, default `false`) filters stores when `ownershipType` is `'digital'` or `'subscription'`.

### 4. Backend & Database (`apps/api`)
- **PGlite storage**: Defaults to `apps/api/data/pglite`, overridable via `PGLITE_DATA_DIR` (useful for isolated restore/migration testing without touching production data).
- **Graceful shutdown**: Always stop the API cleanly (`Ctrl+C` once, wait for `closeDb()`); never kill mid-write, as PGlite WASM can corrupt `pg_wal` if terminated mid-transaction.
- **Snapshot ETag versioning**: `server.ts` hooks `onResponse` to call `bumpDataVersion()` after any successful non-GET/HEAD/OPTIONS request so `GET /api/v1/sync/snapshot` `ETag`/`304` stays accurate.
- **Auth fallback**: `authenticateOrDefault` (`apps/api/src/routes/auth.ts`) verifies Bearer JWT if present and falls back to the primary collector user (`id: 1`) in local single-user mode.
- **Sequence syncing**: Any bulk insert with explicit IDs (`restore-database`, `restore-collection`, `restore-all`, `import-access`) must reset PostgreSQL `serial` sequences via `setval(pg_get_serial_sequence(...), COALESCE(MAX(id), 1))`.

### 5. Frontend UI, Routing & i18n (`apps/web`)
- **Hash routing**: `useHashRoute.ts` manages `#/quick-check`, `#/collection`, `#/backlog`, `#/hall-of-fame`, `#/wanted`, `#/stash`, `#/db`, `#/analytics`, `#/public` and query params (`cat=`, etc.).
- **i18n namespaces** (`apps/web/src/i18n/index.ts`): Title inputs (`titleEs`, `titleEn`, `titleJa`) and modal actions (`save`, `cancel`) live under `forms.*`; entity attributes (`shortCode`, `platform`, `genre`, `series`, `publisher`, `developer`, `releaseDateEu/Us/Jp`, `coverUrl`, `findCoverBtn`, `familyShared`) live under `fields.*`. Always verify keys in `index.ts` (both `es` and `en`).
- **Locale-aware ordering**: In `ES`, Spanish title & EU release date appear first; in `EN`, English title & US release date appear first.
- **Independent tools**: Keep `apps/web/src/components/catalog-assistant/` decoupled from `CatalogGameFormModal.tsx` and `apps/api` (client-side Wikipedia EN/ES, Wikidata, RAWG + read-only existing IGDB endpoint). Keep `SteamImportModal.tsx` / `steamImport.ts` using the stateless `POST /api/v1/metadata/steam/library` proxy (API key is never stored server-side).

### 6. Image Caching, Uploads & Offline Fallback (`apps/api/src/routes/metadata.ts`, `apps/web/src/components/GameCoverThumbnail.tsx`)
- **URL-hashed WebP proxy**: `GameCoverThumbnail.tsx` routes external URLs through `/api/v1/covers/game/:gameId?u=<encodedUrl>` or `/api/v1/covers/item/:category/:id?u=<encodedUrl>` (passing `/api/...` and `data:` URLs straight through). Disk files (`apps/api/data/covers/`) and `ETag`s are keyed by `<id>-<sha256(url)_12>.webp`, enabling `Cache-Control: public, max-age=604800, immutable` (instant offline browser cache) while immediately busting cache whenever a record's URL changes.
- **Server `sharp` + 3-stage fallback**: The API downloads up to 5 MB, converts to max `1200×1200` WebP (`quality: 86`), and `302`-redirects to `remoteUrl` if hotlink-blocked. Client `onError` falls back once from proxy URL → direct `coverUrl` → styled platform/initials badge (resetting in `useEffect([coverUrl])`).
- **Camera/file uploads**: Client pre-scales photos on a `<canvas>` (`image/webp`, `0.88`) before posting base64 JSON to `POST /api/v1/covers/upload`, which saves content-addressed `uploaded-<sha256_16>.webp` and returns `/api/v1/covers/uploaded/<filename>`.

## Deep-Dive Architecture Docs

- `docs/FRONTEND_AND_OFFLINE_PWA.md`: Full end-to-end offline sync lifecycle, image caching/upload pipeline, React state contract, tabs, and badge palettes.
- `docs/API_CONTRACTS.md`: Complete REST API contracts (`/sync`, `/covers`, `/metadata`, `/catalog`, `/collection`, `/wanted`).
- `docs/DATABASE_AND_MIGRATION.md`: 25-table PGlite/PostgreSQL schema, Access sync pipelines, and JSON / Google Drive backup & restore.

## Verification Commands

- Build shared/api/web: `npm.cmd run build` (or `--workspace=apps/api`, `--workspace=apps/web`)
- API integration suite (Vitest + PGlite): `npm.cmd test --workspace=apps/api`
