# REST API Contracts (`@videogames-db/api`)

All backend endpoints are served under the `/api/v1` prefix by the Fastify server ([server.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/api/src/server.ts)).
Shared Zod validation schemas live in [packages/shared/src/schemas/index.ts](file:///c:/Users/mmira/Dev/videogames_db/packages/shared/src/schemas/index.ts).

---

## Authentication & User Context

- **Header**: `Authorization: Bearer <jwt_token>`
- **Local Single-Collector Fallback**: In local development mode, if no `Authorization` header is supplied, `authenticateOrDefault()` ([auth.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/api/src/routes/auth.ts)) defaults to the primary migrated collector account (`id: 1`, `username: "mmira"`).

### `POST /api/v1/auth/register`
Registers a new user account with an isolated collection and returns a signed JWT.
- **Request Body**:
  ```json
  {
    "email": "user@example.com",
    "username": "player1",
    "displayName": "Player One",
    "password": "secretpassword",
    "preferredLocale": "es"
  }
  ```
- **Response (`201 Created`)**:
  ```json
  {
    "token": "<jwt>",
    "user": {
      "id": 2,
      "email": "user@example.com",
      "username": "player1",
      "displayName": "Player One",
      "preferredLocale": "es",
      "hidePricesByDefault": false,
      "isPublicProfile": true
    }
  }
  ```

### `POST /api/v1/auth/login`
Authenticates by email or username.
- **Request Body**: `{ "emailOrUsername": "mmira", "password": "collector123" }`
- **Response (`200 OK`)**: `{ "token": "<jwt>", "user": { ... } }`

### `GET /api/v1/auth/me`
Returns the active user profile and preferences.

### `PATCH /api/v1/auth/preferences`
Updates user preferences.
- **Request Body**:
  ```json
  {
    "preferredLocale": "en",
    "hidePricesByDefault": true,
    "isPublicProfile": true,
    "displayName": "Coleccionista Principal"
  }
  ```

---

## Catalog & Reference Lookups ([catalog.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/api/src/routes/catalog.ts))

### `GET /api/v1/catalog/lookups`
Returns all master reference tables localized to the requested language.
- **Query Params**: `?locale=es|en` (default: `es`)
- **Response (`200 OK`)**:
  ```json
  {
    "locale": "es",
    "platforms": [
      {
        "id": 8,
        "abbreviation": "NGC",
        "name": "GameCube",
        "companyId": 1,
        "releaseDateJp": null,
        "releaseDateUs": null,
        "releaseDateEu": "2002-05-03",
        "generation": 6
      }
    ],
    "genres": [{ "id": 1, "code": "Plat", "nameEs": "Plataformas", "nameEn": "Platformer", "name": "Plataformas" }],
    "conditions": [{ "id": 1, "nameEs": "Nuevo (precintado)", "nameEn": "Brand New (Sealed)", "gradeOrder": 1, "name": "Nuevo (precintado)" }],
    "markets": [{ "id": 1, "code": "PAL-ESP", "nameEs": "PAL España", "nameEn": "PAL Spain", "regionGroup": "EU", "name": "PAL España" }],
    "stores": [{ "id": 12, "name": "Ebay", "websiteUrl": "http://www.ebay.es/", "isDigital": false, "createdByUserId": null }],
    "companies": [{ "id": 1, "name": "Nintendo", "websiteUrl": "http://www.nintendo.es/" }],
    "developers": [{ "id": 8, "name": "Blizzard North", "websiteUrl": null }],
    "series": [{ "id": 40, "name": "Diablo", "companyId": 13, "developerId": 8 }],
    "nfcFigureTypes": [{ "id": 2, "name": "Amiibo", "companyId": 1 }],
    "nfcFigureSeries": [{ "id": 10, "name": "The Legend of Zelda", "typeId": 2, "companyId": 1 }]
  }
  ```

### `GET /api/v1/catalog/games`
Lists and searches catalog games with **Hybrid Per-User Overrides** (`user_game_overrides`) automatically merged into each game.
- **Query Params**:
  - `q`: Search substring matched against `title`, `canonicalTitle`, `shortCode` (`Diminutivo`), `localizedTitles.es`, `localizedTitles.en`, `localizedTitles.ja`, and `localizedTitles.aliases`.
  - `platformId`: Filter by `originalPlatformId`
  - `genreId`: Filter by `genreId`
  - `seriesId`: Filter by `seriesId`
  - `locale`: `es` | `en`
  - `limit`: Max records (default `200`, max `3000`)

### `POST /api/v1/catalog/games`
Creates a new catalog game (shared globally by default, or scoped to the creator when `isPrivate: true`).
- **Request Body (`CreateCatalogGameSchema`)**:
  ```json
  {
    "title": "Metroid Prime",
    "localizedTitles": { "es": "Metroid Prime", "en": "Metroid Prime", "ja": "メトロイドプライム" },
    "shortCode": "MP1",
    "originalPlatformId": 8,
    "genreId": 18,
    "releaseDateJp": "2003-02-28",
    "releaseDateUs": "2002-11-18",
    "releaseDateEu": "2003-03-21",
    "companyId": 1,
    "developerId": 45,
    "seriesId": 12,
    "isPrivate": false
  }
  ```

### `PUT /api/v1/catalog/games/:id/override`
Creates or updates a per-user override (`user_game_overrides`) for a catalog game without altering the global catalog for other users.
- **Request Body (`UserGameOverrideSchema`)**:
  ```json
  {
    "title": "Project Zero",
    "localizedTitles": { "es": "Project Zero", "en": "Fatal Frame", "ja": "零〜zero〜" },
    "shortCode": "PZ1",
    "genreId": 16,
    "seriesId": 95,
    "releaseDateJp": "2001-12-13",
    "releaseDateUs": "2002-03-04",
    "releaseDateEu": "2002-08-30"
  }
  ```

### Master Reference Table Create (`POST`) & Update (`PATCH`) Endpoints
Every non-game catalog entity supports creation and row-level updating:

| Entity | Create Endpoint | Update Endpoint | Supported Payload Fields |
| :--- | :--- | :--- | :--- |
| **Platforms** | `POST /api/v1/catalog/platforms` | `PATCH /api/v1/catalog/platforms/:id` | `{ abbreviation, name, companyId, generation, releaseDateJp, releaseDateUs, releaseDateEu }` |
| **Stores** | `POST /api/v1/catalog/stores` | `PATCH /api/v1/catalog/stores/:id` | `{ name, websiteUrl, isDigital }` |
| **NFC Types** | `POST /api/v1/catalog/nfc-types` | `PATCH /api/v1/catalog/nfc-types/:id` | `{ name, companyId }` |
| **NFC Series** | `POST /api/v1/catalog/nfc-series` | `PATCH /api/v1/catalog/nfc-series/:id` | `{ name, typeId, companyId }` |
| **Series** | `POST /api/v1/catalog/series` | `PATCH /api/v1/catalog/series/:id` | `{ name, companyId, developerId }` |
| **Companies** | `POST /api/v1/catalog/companies` | `PATCH /api/v1/catalog/companies/:id` | `{ name, websiteUrl }` |
| **Developers** | `POST /api/v1/catalog/developers` | `PATCH /api/v1/catalog/developers/:id` | `{ name, websiteUrl }` |
| **Genres** | `POST /api/v1/catalog/genres` | `PATCH /api/v1/catalog/genres/:id` | `{ code, nameEs, nameEn }` |

### Catalog Delete Endpoints
- `DELETE /api/v1/catalog/games/:id`: Deletes a catalog game (returns `409 Conflict` if referenced by collection entries, playlogs, or wanted games).
- `DELETE /api/v1/catalog/:entitySlug/:id`: Deletes an entity from `platforms`, `stores`, `nfc-types`, `nfc-series`, `series`, `companies`, `developers`, or `genres` (returns `409 Conflict` if still in use).

---

## Collection Management & In-Store Lookup ([collection.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/api/src/routes/collection.ts))

Supported `:category` path values:
- `games` (`EntradaVideojuego`)
- `platforms` (`EntradaPlataforma`)
- `controllers` (`Mandos`)
- `accessories` (`Accesorios`)
- `emulation-consoles` (`ConsolaEmuladora`)
- `nfc-figures` (`Figura NFC`)
- `steelbooks` (`Steelbooks`)
- `guides` (`Guia`)
- `artbooks` (`Libro de Arte`)

### `GET /api/v1/collection/check-ownership`
Dedicated instant in-store lookup endpoint.
- **Query Params**:
  - `q`: Title / localized title / `shortCode` search string
  - `gameId`: Exact catalog game ID
  - `barcode`: Scanned EAN/UPC barcode
  - `platformId`: Optional target platform ID in the store (used to distinguish `OWNED_ON_PLATFORM` vs. `OWNED_OTHER_PLATFORM`)
  - `includeFamily`: `true` | `false` (default `true`)
  - `locale`: `es` | `en`
- **Response (`200 OK`)**:
  - Returns matching games with computed `status` (`OWNED_ON_PLATFORM` | `OWNED_OTHER_PLATFORM` | `FAMILY_ONLY` | `NOT_OWNED`), owned `copies` array, and `ancillaryCounts` (`{ steelbooks, guides, artbooks, nfcFigures }`).

### `GET /api/v1/collection/:category`
Lists items in the specified category with full relational joins, filtering, and multi-column sorting.
- **Query Params**:
  - `q`: Search filter
  - `platformId`, `conditionId`, `marketId`, `storeId`: Relational ID filters
  - `includeFamily`: `true` | `false`
  - `sortBy`: `title` | `platform` | `market` | `isSpecialEdition` | `language` | `linkedGame` | `nfcType` | `nfcSeries` | `includedWithConsole` | `includedWithGame` | `purchaseDate` | `store` | `condition` | `price`
  - `sortDir`: `asc` | `desc`
  - `limit` (default `500`, max `5000`), `offset` (default `0`)

### `POST /api/v1/collection/:category`
Adds a new item to the user's collection in the specified category. When adding to `games` with a `barcode`, the barcode is also automatically registered in `catalog_barcodes`.

### `PATCH /api/v1/collection/:category/:id`
Updates an existing owned item in any of the 9 collection categories (`games`, `platforms`, `controllers`, `accessories`, `emulation-consoles`, `nfc-figures`, `steelbooks`, `guides`, `artbooks`).

### `DELETE /api/v1/collection/:category/:id`
Deletes an owned item belonging to the authenticated user.

---

## Backlog & Playthrough Tracker ([collection.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/api/src/routes/collection.ts))

### `GET /api/v1/playlogs`
Lists all backlog and playthrough records belonging to the authenticated user.

### `POST /api/v1/playlogs`
Creates a new backlog or playthrough entry (`CreateGamePlaylogSchema`). Multiple playthroughs per game are supported.
- **Request Body**:
  ```json
  {
    "gameId": 89,
    "platformId": 26,
    "status": "completed",
    "addedDate": "2026-10-20",
    "startedDate": "2026-11-01",
    "finishedDate": "2026-11-28",
    "hoursPlayed": 42.5,
    "score": 9.5,
    "comments": "Incredible atmosphere and level design."
  }
  ```

### `PATCH /api/v1/playlogs/:id`
Updates an existing backlog/playthrough record (`status`, `platformId`, `addedDate`, `startedDate`, `finishedDate`, `hoursPlayed`, `score`, `comments`).

### `POST /api/v1/playlogs/reorder`
Persists manual drag/button ordering for backlog items (`{ "orderedIds": [12, 5, 9] }`).

### `DELETE /api/v1/playlogs/:id`
Deletes a backlog/playthrough record.

---

## Hall of Fame & Wanted List

### Hall of Fame ([collection.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/api/src/routes/collection.ts))
- `GET /api/v1/hall-of-fame`: Lists the user's Hall of Fame entries ordered by `sortOrder`.
- `POST /api/v1/hall-of-fame`: Inducts or updates a collection copy (`{ gameEntryId, reason }`, unique per `(userId, gameEntryId)`).
- `PATCH /api/v1/hall-of-fame/:id`: Updates `gameEntryId` or `reason`.
- `POST /api/v1/hall-of-fame/reorder`: Persists manual ranking order (`{ orderedIds }`).
- `DELETE /api/v1/hall-of-fame/:id`: Removes an entry from the Hall of Fame.

### Wanted / Searched Games ([wanted.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/api/src/routes/wanted.ts))
- `GET /api/v1/wanted-games`: Lists wanted games for the user.
- `POST /api/v1/wanted-games`: Adds a wanted game (`{ name, platformId, maxPrice, gameId, addedDate }`).
- `PATCH /api/v1/wanted-games/:id`: Updates a wanted game.
- `DELETE /api/v1/wanted-games/:id`: Deletes a wanted game.

---

## Cover Art Search, Uploads & WebP Disk Cache ([metadata.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/api/src/routes/metadata.ts))

- `GET /api/v1/covers/game/:gameId?u=<remoteUrl>`: Serves the locally cached and resized **WebP** thumbnail (`apps/api/data/covers/game-<id>-<urlhash>.webp`) with `ETag` (`304 Not Modified`) and `Cache-Control: public, max-age=604800`. Downloads (capped at 5 MB) and compresses with `sharp` on first request.
- `GET /api/v1/covers/item/:category/:id?u=<remoteUrl>`: Serves cached WebP thumbnails for collection items (`item-<category>-<id>-<urlhash>.webp`).
- `POST /api/v1/covers/upload`: Accepts a base64 `imageData` data URL (up to 10 MB), converts it to WebP on disk, and returns `{ url: "/api/v1/covers/uploaded/<filename>" }`.
- `GET /api/v1/covers/uploaded/:filename`: Serves uploaded WebP collection item photos.
- `GET /api/v1/metadata/covers/search?q=<title>&platform=<abbr>`: Searches Google/IMDb, Libretro Boxart CDN, Wikipedia (`ES`/`EN`), Steam Store Search, and optional RAWG concurrently.
- `POST /api/v1/metadata/covers/resolve-batch`: Concurrently resolves and caches covers for a batch of `gameIds`.
- `POST /api/v1/metadata/covers/refresh-disk-cache`: Clears local cached files on disk without removing `coverUrl` links so images re-download cleanly.
- `DELETE /api/v1/metadata/covers/clear-all`: Clears all auto-cached covers from the database and disk.

---

## Offline Sync Engine ([sync.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/api/src/routes/sync.ts))

### `GET /api/v1/sync/snapshot`
Returns a complete point-in-time snapshot of the user's resolved `catalogGames`, `lookups`, `collection` (all 9 categories), `playlogs`, `wantedGames`, and `hallOfFame` so the PWA can populate `Dexie.js` (IndexedDB) for 100% offline usage. Supports `ETag` / `If-None-Match` (`304 Not Modified`).

### `POST /api/v1/sync/push`
Processes an array of offline mutations queued while the device had no reception. Uses `clientMutationId` recorded in `processed_mutations` to guarantee idempotency across retries, and resolves temporary negative IDs for newly created offline games, catalog entities, collection entries, and Hall of Fame items.
- **Supported `action` values**: `CREATE_CATALOG_GAME`, `CREATE_GAME_ENTRY`, `UPDATE_GAME_ENTRY`, `UPDATE_GAME_OVERRIDE`, `LINK_BARCODE`, `DELETE_BARCODE`, `UPSERT_PLAYLOG`, `DELETE_PLAYLOG`, `REORDER_PLAYLOGS`, `UPSERT_WANTED_GAME`, `DELETE_WANTED_GAME`, `UPSERT_COLLECTION_ITEM`, `DELETE_COLLECTION_ITEM`, `UPSERT_CATALOG_ENTITY`, `DELETE_CATALOG_GAME`, `DELETE_CATALOG_ENTITY`, `UPSERT_HALL_OF_FAME`, `DELETE_HALL_OF_FAME`, `REORDER_HALL_OF_FAME`.
- **Request Body (`SyncPushBatchSchema`)**:
  ```json
  {
    "mutations": [
      {
        "clientMutationId": "1732970000000-abc1234",
        "action": "CREATE_GAME_ENTRY",
        "payload": {
          "gameId": 89,
          "platformId": 26,
          "price": 19.95,
          "storeId": 12,
          "marketId": 1,
          "conditionId": 2,
          "isSpecialEdition": false
        },
        "createdAt": "2026-11-30T12:00:00.000Z"
      }
    ]
  }
  ```

### `POST /api/v1/sync/restore-database`
Restores/upserts the catalog database (`companies`, `developers`, `platforms`, `genres`, `stores`, `series`, `nfcTypes`, `nfcSeries`, `conditions`, `markets`, `games`) from a JSON backup exported via **Export database as JSON** (`bodyLimit: 50 MiB`). Runs inside a transaction, ensures the authenticated/default user row exists, upserts records by `id`, and synchronizes PostgreSQL `serial` sequences so subsequent inserts do not collide. Returns `{ ok: true, counts }`.

### `POST /api/v1/sync/restore-collection`
Replaces the user's collection data from a JSON backup exported via **Export collection data as JSON** (`bodyLimit: 50 MiB`). Runs inside a transaction, clears existing user-scoped collection tables (`game_entries`, `platform_entries`, `controller_entries`, `accessory_entries`, `emulation_console_entries`, `nfc_figure_entries`, `steelbook_entries`, `guide_entries`, `artbook_entries`, `wanted_games`, `game_playlogs`, `hall_of_fame`), and re-inserts all rows (accepting both camelCase `emulationConsoles`/`nfcFigures` and kebab-case `'emulation-consoles'`/`'nfc-figures'` keys), then syncs `serial` sequences. Returns `{ restored: true, counts }`.

### `POST /api/v1/sync/restore-all`
Atomically restores both the catalog database and all user collection data from a unified JSON backup exported via **Export all data as JSON** (`type: 'gamevault-full-backup'`, `{ database, collectionData }`, `bodyLimit: 50 MiB`). Runs database restoration first and collection restoration second inside a single PostgreSQL transaction, syncing all `serial` sequences. Returns `{ restored: true, counts: { database, collection } }`.

---

## Covers, Uploads, Barcode Registry & IGDB Metadata ([metadata.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/api/src/routes/metadata.ts))

- `GET /api/v1/covers/game/:gameId?u=<encodedUrl>`: Serves a cached `1200×1200` WebP cover from `apps/api/data/covers/game-<gameId>-<urlHash12>.webp` with `ETag` (`304 Not Modified`) and `Cache-Control: public, max-age=604800, immutable`. Downloads and converts via `sharp` on first miss, or `302`-redirects to `remoteUrl` if the remote host blocks server-side fetch.
- `GET /api/v1/covers/item/:category/:id?u=<encodedUrl>`: Same URL-hashed `sharp` WebP disk cache (`item-<category>-<id>-<urlHash12>.webp`) for custom collection item images across all 9 categories.
- `POST /api/v1/covers/upload`: Accepts `{ imageData: "data:image/...;base64,..." }` (`bodyLimit: 10 MiB`), converts to `1200×1200` WebP (`quality: 86`), writes content-addressed `uploaded-<sha256_16>.webp` to `apps/api/data/covers/`, and returns `{ url: "/api/v1/covers/uploaded/uploaded-<hash>.webp" }`.
- `GET /api/v1/covers/uploaded/:filename`: Serves uploaded `uploaded-<hex16>.webp` files with `ETag` and `7-day immutable` caching.
- `POST /api/v1/metadata/covers/resolve-batch`: Batch-resolves missing covers (`{ gameIds: number[] }`) across Libretro, Google/IMDb, Wikipedia ES/EN, and Steam, caching resolved WebP files to disk.
- `POST /api/v1/metadata/covers/refresh-disk-cache`: Deletes cached `game-*` and `item-*` `.webp` files on disk (keeping database URLs and `uploaded-*` user photos intact) so covers re-download cleanly on next view.
- `GET /api/v1/metadata/barcode/:code`: Checks `catalog_barcodes` for a known EAN/UPC barcode and returns the linked `game`, `platformId`, `marketId`, and the user's `ownedCopiesCount`.
- `POST /api/v1/metadata/barcode`: Links or updates (upserts) an EAN/UPC barcode to `{ barcode, gameId, platformId, marketId, editionTitle }` in the shared global registry (offline `LINK_BARCODE` sync mutations likewise upsert on conflict).
- `DELETE /api/v1/metadata/barcode/:code`: Removes an EAN/UPC barcode mapping from `catalog_barcodes`.
- `GET /api/v1/metadata/igdb/search?q=<title>`: Queries the Twitch/IGDB API v4 for cover art (`t_cover_big`), alternative/localized titles, and regional release dates mapped by IGDB region codes (`5 -> releaseDateJp`, `2 -> releaseDateUs`, `1/8 -> releaseDateEu`).

---

## Digital Stash ([stash.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/api/src/routes/stash.ts))

- `GET /api/v1/stash-games`: Lists all `stash_games` for the authenticated user.
- `POST /api/v1/stash-games`: Creates a single stash entry (`{ title, storeId, platformId, externalAppId, notes, addedDate }`).
- `POST /api/v1/stash-games/bulk`: Bulk-creates up to 500 stash entries, skipping duplicates by normalized `(title, storeId)` or `externalAppId`. Returns `{ createdCount, skippedCount, items }`.
- `PATCH /api/v1/stash-games/:id`: Updates a stash entry.
- `DELETE /api/v1/stash-games/:id`: Deletes a stash entry.

---

## Spending Analytics & Public Showcase

- `GET /api/v1/analytics/summary?includeFamily=true|false` ([analytics.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/api/src/routes/analytics.ts)):
  - Returns `totalItems`, `totalSpent`, `avgItemPrice`, `categoryBreakdown` (across all 9 categories), `byYear` (annual games vs. total spending), `byPlatform`, and `byStore`.
- `GET /api/v1/public/u/:username?locale=es|en` ([public.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/api/src/routes/public.ts)):
  - Returns a read-only showcase of the user's collection if `isPublicProfile === true`, strictly omitting `price`, `store`, `storeId`, `purchaseDate`, and private `notes`.
