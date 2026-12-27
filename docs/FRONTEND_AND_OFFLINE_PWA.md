# Frontend PWA, Offline Sync & Visual Badge System (`@videogames-db/web`)

This document covers the internal design of the React 19 + Vite PWA in `apps/web`.

---

## 1. Offline-First Architecture (`Dexie.js` IndexedDB)

File: [apps/web/src/db/offline-db.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/db/offline-db.ts)

To ensure the app works reliably inside physical stores with poor or zero cellular coverage, the frontend uses a local IndexedDB database (`GameVaultOfflineDB`) managed by **Dexie.js** with four object stores:

1. `catalogGames`: Caches all 2,565+ catalog games with resolved per-user overrides and localized titles (`es`, `en`, `ja`).
2. `gameEntries`: Caches all 4,027+ owned video game copies.
3. `lookupBundles`: Caches a single `'current'` bundle containing all `platforms`, `genres`, `conditions`, `markets`, `stores`, `series`, `companies`, `developers`, `nfcFigureTypes`, `nfcFigureSeries`, `barcodes`, `playlogs`, `wantedGames`, `stashGames`, `hallOfFame`, `otherCategories`, and `ancillaryCountsByGame` (counts of owned steelbooks, guides, artbooks, and NFC figures per game).
4. `mutationQueue`: Stores pending offline writes (`CREATE_CATALOG_GAME`, `CREATE_GAME_ENTRY`, `UPDATE_GAME_ENTRY`, `UPDATE_GAME_OVERRIDE`, `LINK_BARCODE`, `DELETE_BARCODE`, `UPSERT_PLAYLOG`, `DELETE_PLAYLOG`, `REORDER_PLAYLOGS`, `UPSERT_WANTED_GAME`, `DELETE_WANTED_GAME`, `UPSERT_STASH_GAME`, `DELETE_STASH_GAME`, `UPSERT_COLLECTION_ITEM`, `DELETE_COLLECTION_ITEM`, `UPSERT_CATALOG_ENTITY`, `DELETE_CATALOG_GAME`, `DELETE_CATALOG_ENTITY`, `UPSERT_HALL_OF_FAME`, `DELETE_HALL_OF_FAME`, `REORDER_HALL_OF_FAME`) keyed by a unique `clientMutationId`.

### End-to-End Offline Sync Lifecycle ([offline-db.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/db/offline-db.ts), [sync.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/api/src/routes/sync.ts))

1. **Optimistic Local Write + Temporary Negative IDs**:
   - Every offline-capable mutation goes through `queueOrExecuteMutation(action, payload)` in `offline-db.ts`.
   - New records created client-side receive a negative temporary integer ID (`-Math.floor(Math.random() * 1_000_000)`), which is written optimistically to IndexedDB (`catalogGames`, `gameEntries`, or `lookupBundles`) and attached to `payload.tempId` (and returned as `tempId` so chained mutations in the same session—e.g., creating a catalog game, adding an owned copy, and linking a Wanted item or Hall of Fame entry—can reference that negative ID immediately).
   - **Mandatory React Refresh**: Because `AppDataContext.tsx` stores `catalogGames`, `gameEntries`, `lookups`, and `pendingMutationsCount` in React `useState` (not `useLiveQuery`), callers **must** `await loadFromIndexedDb()` immediately after any `offlineDb` write or `queueOrExecuteMutation(...)` call so the UI and pending-sync badge update synchronously.
2. **Single-Flight Push (`flushOfflineMutationQueue`)**:
   - Mutations are persisted in `offlineDb.mutationQueue` with a unique `clientMutationId` (`${Date.now()}-${random}`).
   - `flushOfflineMutationQueue()` guards execution with a module-level `flushInFlight` promise mutex (`if (flushInFlight) return flushInFlight;`) so `window.onLine` events, manual sync button clicks, and immediate online flushes inside `queueOrExecuteMutation()` never send duplicate concurrent `/api/v1/sync/push` requests.
   - **Selective Queue Deletion**: `POST /api/v1/sync/push` returns `{ processedCount, appliedIds }`, and the client deletes **only** `offlineDb.mutationQueue.bulkDelete(result.appliedIds)` — never `mutationQueue.clear()` — so any new mutation queued while the HTTP request was in flight is preserved.
3. **Sequential Server Application & Temp-ID Remapping (`POST /api/v1/sync/push`)**:
   - The server iterates `mutations` **sequentially in array order**.
   - Before executing a mutation, it inserts `{ clientMutationId, userId, action }` into `processed_mutations` (`onConflictDoNothing().returning()`). If nothing is returned, the mutation was already applied in an earlier retry and is skipped (`appliedIds.push(...)`).
   - Whenever a `CREATE_*` or `UPSERT_*` mutation with a negative `tempId`/`id` inserts a row into PostgreSQL, the generated `serial` ID is recorded in a request-scoped map (`tempGameIdMap`, `tempEntryIdMap`, `tempEntityIdMap`, `tempPlaylogIdMap`, `tempWantedIdMap`, `tempHofIdMap`, `tempCollectionItemIdMap`).
   - Every subsequent mutation in the batch resolves all foreign keys and target IDs through `resolveGameId`, `resolveEntryId`, `resolveEntityId`, etc., and validates the DB payload with `assertNoNegativeIds(action, row)` before writing to PostgreSQL.
4. **Strict Push-Before-Pull & `ETag` Snapshot Replacement (`syncSnapshotFromServer`)**:
   - `syncSnapshotFromServer(locale)` **always** awaits `flushOfflineMutationQueue()` **first**, *before* calling `GET /api/v1/sync/snapshot?locale=${locale}`. Pulling a snapshot while unpushed mutations exist in `mutationQueue` would overwrite optimistic IndexedDB rows during `clear()` + `bulkPut()`.
   - `server.ts` hooks Fastify's `onResponse` to call `bumpDataVersion()` after any successful (`2xx`) non-`GET`/`HEAD`/`OPTIONS` request (including `/api/v1/sync/push`).
   - The client sends `If-None-Match` with the last stored `ETag` (`localStorage['gamevault_snapshot_etag_' + locale]`). If nothing changed on the server, the API returns `304 Not Modified` in `<2ms` and IndexedDB is untouched.
   - When data changed (e.g., right after `/sync/push` minted real PostgreSQL `serial` IDs), the API returns `200 OK` with the new `ETag` and full snapshot, and `offline-db.ts` replaces `catalogGames`, `gameEntries`, and `lookupBundles` inside a single atomic Dexie `'rw'` transaction (`offlineDb.transaction('rw', ...)`), cleanly swapping all negative temporary IDs for their permanent PostgreSQL IDs.

---

## 2. Modular App Architecture, Routing & Tab Views

Files:
- [apps/web/src/context/AppDataContext.tsx](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/context/AppDataContext.tsx) — Global offline-first state, sync triggers, `localStorage`-persisted `AppOptions`, badge renderers, and modal openers.
- [apps/web/src/hooks/useHashRoute.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/hooks/useHashRoute.ts) — Hash-based tab & filter routing (`#/quick-check`, `#/collection`, `#/backlog`, `#/hall-of-fame`, `#/wanted`, `#/database`, `#/analytics`, `#/public`).
- [apps/web/src/App.tsx](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/App.tsx) — App shell, lazy-loaded tab views, modal mounting, and mobile hardware back-button (`popstate`) modal closing.
- [apps/web/src/tabs/](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/tabs) — `StoreTab.tsx`, `ExplorerTab.tsx`, `BacklogTab.tsx`, `HallOfFameTab.tsx`, `WantedTab.tsx`, `CatalogTab.tsx`, `AnalyticsTab.tsx`, `PublicTab.tsx`.

### Category-Specific Table Schemas
Each category in the **Collection** tab displays only the columns that exist in its corresponding Access table:
- **Video Games (`games`)**: `Title`, `Platform`, `Market / Region`, `Collector's Edition` (`Ed. Coleccionista`), `Purchase Date`, `Store`, `Condition`, `Price`
- **Consoles (`platforms`)**: `Title / Platform`, `Platform`, `Purchase Date`, `Store`, `Condition`, `Price`
- **Controllers (`controllers`) & Accessories (`accessories`)**: `Title / Description`, `Platform`, `Included with Console`, `Purchase Date`, `Store`, `Condition`, `Price`
- **Emulation Consoles (`emulation-consoles`)**: `Title`, `Purchase Date`, `Store`, `Price` *(no Platform or Condition)*
- **NFC Figures (`nfc-figures`)**: `Title`, `Linked Game`, `NFC Type`, `NFC Series`, `Purchase Date`, `Store`, `Price` *(no Platform or Condition)*
- **Steelbooks (`steelbooks`)**: `Title`, `Platform`, `Included with Game`, `Purchase Date`, `Store`, `Price` *(no Condition)*
- **Strategy Guides (`guides`)**: `Title`, `Language` (`Idioma`), `Purchase Date`, `Store`, `Price` *(no Platform or Condition)*
- **Artbooks (`artbooks`)**: `Title`, `Linked Game`, `Purchase Date`, `Store`, `Price` *(no Platform or Condition)*

### Reactive Client-Side Sorting (`sortedCategoryItems`)
- The frontend fetches up to `5,000` records for the active category and sorts the full list in memory inside a `useMemo` hook (`sortItemsClientSide`) whenever the user clicks any column header.
- Empty/null values (`—`) are always pushed to the bottom of the table in both ascending (`asc`) and descending (`desc`) modes.
- The **Condition (`Estado`)** column sorts by semantic grade (`gradeOrder` `1..7`: *Nuevo (precintado)* -> *Muy mal*) rather than alphabetically.
- Client-side pagination (`25 / 50 / 100` rows per page, default `50`) keeps DOM rendering instantaneous (`<5ms`).

### Backlog, Hall of Fame & Wanted Views
- **Backlog & Playthrough Tracker** ([BacklogTab.tsx](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/tabs/BacklogTab.tsx), [PlaylogFormModal.tsx](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/components/PlaylogFormModal.tsx)): Tracks playthroughs across 6 statuses (`to_play`, `playing`, `completed`, `mastered`, `on_hold`, `dropped`), with `addedDate`, start/finish dates, platform played on, hours played, `0.0–10.0` score (`0.5` step), manual priority ordering, and personal review comments.
- **Hall of Fame** ([HallOfFameTab.tsx](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/tabs/HallOfFameTab.tsx), [HallOfFameFormModal.tsx](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/components/HallOfFameFormModal.tsx)): Curated Top 3 Podium and Honor Roll gallery linked to specific owned `game_entries`, featuring blurred cover/copy backgrounds, manual ranking, personal quotes, and copy metadata.
- **Wanted List** ([WantedTab.tsx](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/tabs/WantedTab.tsx), [WantedGameFormModal.tsx](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/components/WantedGameFormModal.tsx)): Tracks hunted games with optional catalog links and target max prices. Purchased items remain in `wanted_games` linked via `purchasedGameEntryId` (highlighted in emerald, toggleable via **Show purchased**, and inspectable via **View in collection**), and existing collection copies can be linked manually to restore wanted history. Active unpurchased matches also trigger **Wanted Alert** banners with `maxPrice` on **Quick Check** cards and **Barcode Scanner** results, and adding a copy from either view automatically marks the matching wanted entry as purchased.
- **Barcode Scanner & EAN Management** ([BarcodeScannerModal.tsx](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/components/BarcodeScannerModal.tsx), [BarcodeEditModal.tsx](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/components/BarcodeEditModal.tsx)): Scans or enters EAN/UPC codes against `catalog_barcodes`, supports linking new codes, and provides a **Reset code** action on matched codes. An optional **EAN Barcodes** sub-tab in **DB** (`visibleCatalogSubTabs.barcodes`, hidden by default in **Options**) lists all registered codes with sorting, search, edit (`BarcodeEditModal`), and delete actions, and reveals a per-game **Barcode** button (`GameBarcodesDialog`) on **DB -> Video Games** rows that have EAN entries.
- **Options, Backups & Google Drive** ([OptionsModal.tsx](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/components/OptionsModal.tsx), [export.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/utils/export.ts), [google-drive.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/utils/google-drive.ts)): Configurable visible tabs, sub-tabs, form defaults, DB ID visibility, catalog delete guard, cover cache maintenance, **Export collection data as JSON** / **Export database as JSON** / **Export all data as JSON** + CSV / tab-separated physical-games CSV exports, a collapsible **Restore from JSON** panel (**Restore collection**, **Restore database**, and **Restore all data**), and client-side **Google Drive Backup & Restore** (`drive.file` scope, `VITE_GOOGLE_CLIENT_ID` or `localStorage`).
- **DB -> Video Games Expandable Copies** ([CatalogTab.tsx](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/tabs/CatalogTab.tsx), [CatalogGamesTable.tsx](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/tabs/catalog/CatalogGamesTable.tsx)): Expandable rows on the catalog games table revealing owned copies in-memory with zero extra DB queries, plus Duplicate and Edit actions.
- **Catalog Data Assistant (External Metadata)** ([CatalogEnrichmentModal.tsx](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/components/catalog-assistant/CatalogEnrichmentModal.tsx), [sources.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/components/catalog-assistant/sources.ts)): Isolated two-column enrichment modal enabled via **Options -> Show external data assistant in DB -> Video Games** (`showCatalogEnrichmentTool`, off by default). Compares editable DB fields against read-only results fetched from **Wikipedia EN**, **Wikipedia ES**, **Wikidata**, **IGDB**, and **RAWG** (optional API key in `localStorage`), with per-field `←` copy buttons, green highlighting for matching values (including normalized dates), single-column cover art controls, and **Previous** / **Next** / **Save & Next** navigation through the filtered catalog table.

---

## 3. Bilingual Localization (`ES` / `EN`) & Locale-Aware Field Ordering

Files:
- [apps/web/src/i18n/index.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/i18n/index.ts)
- [apps/web/src/components/CollectionItemFormModal.tsx](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/components/CollectionItemFormModal.tsx)
- [apps/web/src/components/CatalogEntityEditModal.tsx](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/components/CatalogEntityEditModal.tsx)

When switching between **Spanish (`ES`)** and **English (`EN`)**:
1. All UI navigation, table headers, ownership badges, and modal labels update immediately via `react-i18next`.
2. Bilingual database fields (`Condition`, `Market`, `Genre`) switch between `nameEs` and `nameEn`.
3. Game titles resolve to `game.localizedTitles[locale] ?? game.title`, and all dropdown selectors (`Title`, `Store`, `Series`, `Company`, `Developer`) re-sort alphabetically (`A–Z`) using `localeCompare(..., locale, { sensitivity: 'base' })`.
4. In the **Add to Catalog**, **Customize Override**, and **Edit Platform / Genre** dialogs, the input fields dynamically reorder to put the user's active language and region first:
   - **Spanish (`ES`) active**:
     - Titles: `Título en Español` -> `Título en Inglés` -> `Título en Japonés / Alternativo`
     - Launch Dates: `Lanzamiento Europa (UE)` -> `Lanzamiento USA` -> `Lanzamiento Japón (JP)`
   - **English (`EN`) active**:
     - Titles: `English Title` -> `Spanish Title` -> `Japanese / Alternative Title`
     - Launch Dates: `Release Date USA` -> `Release Date Europe (EU)` -> `Release Date Japan (JP)`

---

## 4. Visual Color Systems ([apps/web/src/utils/badges.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/utils/badges.ts))

### Official Platform Hardware Color Palette (`getPlatformBadgeStyle`) & SVG Logos ([PlatformLogo.tsx](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/components/PlatformLogo.tsx))
Maps all 38 platform abbreviations (`X360`, `XBOX`, `XONE`, `XS`, `NDS`, `3DS`, `NGC`, `NES`, `SNES`, `N64`, `WII`, `WIIU`, `NS`, `NS2`, `GB`, `GBC`, `GBA`, `PSP`, `PSX`, `PS2`, `PS3`, `PS4`, `PS5`, `PS VITA`, `SMS`, `SMD`, `SS`, `DC`, `GG`, `PC`, `NG`, `AJ`, `A2600`, `A5200`, `A7800`, `N-GAGE`, `EC`, `MULTI`) to their authentic hardware colors, and renders inline `currentColor` SVG console logos from `apps/web/assets/icons/` inside `renderPlatformBadge`.

### Region (`Mercado`) Flag Gradients (`getMarketBadgeStyle`)
Maps all 9 regional market codes to flag-inspired CSS gradients:
- `PAL-ESP`: Spanish flag red-gold-red gradient
- `PAL-UK`: UK Union Jack royal blue & crimson gradient
- `USA`: Stars & Stripes navy blue & crimson gradient
- `JP`: Rising Sun crimson & white radial gradient
- `PAL-FR`: French blue-slate-red gradient
- `PAL-IT`: Italian emerald-slate-crimson gradient
- `PAL-DE`: German black-red-gold gradient
- `PAL-otro`: European Union royal blue & gold stars gradient
- `Asia`: Imperial purple & gold gradient

### Condition (`Estado`) Semantic Palette (`getConditionBadgeStyle`)
Maps condition IDs `1..7` along a semantic green-to-red health scale:
- `1` (*Nuevo precintado* / *Brand New Sealed*): Deep emerald-teal (`#064E3B` / `#10B981`)
- `2` (*Como nuevo* / *Like New*): Vibrant emerald green
- `3` (*Muy bien* / *Very Good*): Forest green (`#14532D` / `#22C55E`)
- `4` (*Bien* / *Good*): Amber yellow (`#713F12` / `#EAB308`)
- `5` (*Regular* / *Fair*): Warm orange (`#7C2D12` / `#F97316`)
- `6` (*Mal* / *Poor*): Red (`#7F1D1D` / `#EF4444`)
- `7` (*Muy mal* / *Very Poor*): Dark crimson (`#450A0A` / `#DC2626`)

---

## 5. Image Caching, Upload & Offline Fallback Pipeline

Files:
- [apps/api/src/routes/metadata.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/api/src/routes/metadata.ts) — Server-side `sharp` WebP disk cache, `ETag` / `immutable` HTTP caching, `302` hotlink fallback, and content-addressed photo upload endpoints.
- [apps/web/src/components/GameCoverThumbnail.tsx](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/components/GameCoverThumbnail.tsx) — Unified thumbnail component with proxy URL resolution, two-stage `onError` fallback, and hardware-styled initials placeholder.
- [apps/web/src/components/forms/CollectionEntryFormModal.tsx](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/components/forms/CollectionEntryFormModal.tsx) — Client-side `<canvas>` WebP pre-scaling before upload.

### 1. URL-Hashed Proxy Endpoints & Cache Busting
- Database rows (`games.cover_url`, `user_game_overrides.cover_url`, and collection `*.image_url`) store either an external HTTPS URL or a local uploaded path (`/api/v1/covers/uploaded/uploaded-<hash>.webp`).
- Instead of rendering external URLs directly in `<img src="...">`, `GameCoverThumbnail.tsx` rewrites positive-ID items to:
  - Catalog games: `/api/v1/covers/game/${gameId}?u=${encodeURIComponent(coverUrl)}`
  - Collection items: `/api/v1/covers/item/${category}/${itemId}?u=${encodeURIComponent(imageUrl)}`
  - Paths already starting with `/api/` or `data:` (or records with negative temporary offline IDs where `itemId <= 0`) bypass the proxy and use the URL directly.
- **Why `?u=<encodedUrl>` + URL hash is critical**: On disk (`apps/api/data/covers/`), cached files are named `game-${id}-${sha256(remoteUrl).slice(0, 12)}.webp` (or `item-${cat}-${id}-${urlHash}.webp`) with matching `ETag: "cover-${id}-${urlHash}"`.
  - Because the URL hash is part of both the request query string (`?u=`) and the `ETag`, the server safely sends `Cache-Control: public, max-age=604800, immutable` (7 days).
  - Once viewed online, thumbnails load instantaneously from the browser's HTTP disk cache with **zero network round-trips** (even when completely offline in a store).
  - Whenever the user edits a game's cover URL, `?u=` changes immediately, bypassing the immutable browser cache entry and caching a new `.webp` file without ever serving a stale image.

### 2. Server-Side `sharp` Normalization & Anti-Hotlink Redirect
- On a cache miss in `/api/v1/covers/game/:gameId` or `/api/v1/covers/item/:category/:id`:
  1. The server downloads the remote image (up to `5 MB` max stream, browser-like `User-Agent`).
  2. `sharp` resizes and compresses the image (`fit: 'inside'`, `withoutEnlargement: true`, max `1200×1200` px, WebP `quality: 86`) and writes it atomically to `apps/api/data/covers/`.
  3. Subsequent requests hit `fs.existsSync(hashedPath)` (or return `304 Not Modified` on `If-None-Match`).
  4. **Anti-hotlink fallback**: If the remote CDN blocks Node.js `fetch` (e.g., Cloudflare TLS fingerprinting or strict Referer rules), the API responds with `reply.redirect(remoteUrl)` (`302`) so the user's browser can still fetch the image directly.

### 3. Client-Side 3-Stage Fallback State Machine (`GameCoverThumbnail.tsx`)
- `GameCoverThumbnail` maintains two local booleans—`useDirectFallback` and `imgFailed`—and **resets both inside `useEffect(() => { ... }, [coverUrl])`** so editing a URL immediately retries rendering:
  1. **Stage 1 (Proxy WebP)**: Attempts `/api/v1/covers/...?u=...`.
  2. **Stage 2 (Direct URL Fallback)**: If Stage 1 fires `onError` (e.g., the device is offline and that specific image wasn't in browser HTTP cache yet, or the local API is unreachable while testing), `onError` sets `setUseDirectFallback(true)` so `<img>` retries directly against the raw `coverUrl`.
  3. **Stage 3 (Platform Initials Badge)**: If Stage 2 also fails (or `coverUrl` is empty), `setImgFailed(true)` renders a deterministic cover placeholder styled with the platform's official hardware colors (`getPlatformBadgeStyle(platformAbbreviation)`) and 2-letter title initials.

### 4. Camera & Local Photo Uploads
- Mobile camera photos (`4–12 MB` JPEG/HEIC) are **pre-scaled in the browser** before upload: `FileReader` loads the file into an `HTMLImageElement`, draws it onto a `<canvas>` capped at `1200 px` max dimension, and encodes `canvas.toDataURL('image/webp', 0.88)` (typically `<150 KB`).
- The client sends `{ imageData: dataUrl }` to `POST /api/v1/covers/upload` (`bodyLimit: 10 MiB`), which validates the base64 data URL, runs `sharp` (`1200×1200` WebP `quality: 86`), hashes the optimized WebP buffer (`sha256.slice(0, 16)`), writes content-addressed `uploaded-${hash}.webp` to `apps/api/data/covers/`, and returns `{ url: "/api/v1/covers/uploaded/uploaded-<hash>.webp" }`.
- `GET /api/v1/covers/uploaded/:filename` serves those files with `ETag` + `Cache-Control: public, max-age=604800, immutable`, and **Options → Refresh disk cache** (`POST /api/v1/metadata/covers/refresh-disk-cache`) only deletes re-fetchable `game-*` / `item-*` cache files while strictly preserving `uploaded-*` user photos.
