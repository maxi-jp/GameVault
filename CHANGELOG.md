# Changelog

All notable changes to **GameVault** (`videogames_db`) are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses [Semantic Versioning](https://semver.org/).

## [1.16.10] - 2026-12-29

### Changed
- Replaced the generic `Gamepad2` icon in the `SteamImportModal` header with `<StoreLogo storeName="Steam" />`.

## [1.16.9] - 2026-12-29

### Fixed
- Fixed `existingSteamEntry` matching in `matchSteamLibrary` (`steamImport.ts`) so PC digital copies from other stores (e.g. Epic Games Store, GOG, Prime Gaming) are no longer treated as an existing Steam copy when `steamStoreId` is known; only copies with `storeId === steamStoreId` or a store-less PC digital copy match.

## [1.16.8] - 2026-12-29

### Fixed
- Restored `cursor: pointer` on enabled `<button>`, `[role="button"]`, and `<select>` elements via `@layer base` in `apps/web/src/index.css` (Tailwind CSS v4 Preflight defaults buttons to `cursor: default`).

## [1.16.7] - 2026-12-29

### Fixed
- Normalized additional apostrophe/quote lookalikes (including acute accent `´`, `` ` ``, `‘`, `ʼ`, `′`, `“`, `”`) in `normalizeSteamTitle` (`steamImport.ts`) so titles like `Don´t` match `Don't` across both the DB catalog and pasted Steam purchase history.
- Added purchase-history matching fallback in `matchSteamLibrary` against the matched/manually linked catalog game's titles (`title`, `canonicalTitle`, `localizedTitles.en`, `localizedTitles.es`, exact + year-stripped) so manually linked games still pull `purchaseDate` and `price` when Steam's title differs.

## [1.16.6] - 2026-12-28

### Added
- Added a **Default game filter (physical / digital)** selector under **Options → General** (`AppOptions.defaultOwnershipFilter`) that persists in `localStorage` and updates the active ownership filter immediately.

### Changed
- Replaced the generic `Gamepad2` icon on the **Import from Steam** button in **Options** (`OptionsModal.tsx`) with `<StoreLogo storeName="Steam" />`.

## [1.16.5] - 2026-12-28

### Added
- Added **Android** platform SVG logo (`h-[10px]`, keys `ANDROID` / `AND`) in `PlatformLogo.tsx` and official Android green badge colors in `badges.ts`.
- Added `StoreLogo.tsx` with monochrome `currentColor` logos for **Steam**, **GOG**, **Epic Games Store** (`evenodd` knockout cutout), **Nintendo eShop**, **PlayStation Store** (`PSN`), and **Xbox Store** (`MS Store` / `Microsoft Store`).
- Rendered store logos next to the **Digital** / **Subscription** ownership label with a `|` separator (`[Cloud] Digital | [StoreLogo]`) in `StoreTab.tsx`, falling back to store name text for other stores.
- Added a compact `v{APP_VERSION}` badge under the **GameVault** header in `App.tsx` (visible on mobile and desktop).

## [1.16.4] - 2026-12-28

### Changed
- Renamed the Spanish label for **Digital Stash** from **Archivo Digital** to **Trastero** in `apps/web/src/i18n/index.ts` and `README.md`.
- Changed the **DB** navigation tab icon from `Sparkles` to `Database` in `App.tsx`.
- Added Lucide icons to all 10 DB sub-tab buttons in `CatalogTab.tsx` (`Gamepad2`, `Cpu`, `Store`, `Nfc`, `Layers`, `Library`, `Building2`, `Code2`, `Tag`, `Barcode`).
- Added live genre icons on the left of each row in **DB → Genres** (`CatalogEntityTables.tsx`).
- Expanded and reordered `genreIcons.ts` with 36+ custom genre icons (ordered most-specific first so `survival horror` keeps `Skull` while `supervivencia` uses `TentTree`, `gestión deportiva` uses `Cap`, `cinematic platform` / `plataformas con puzzles` / `platform-adventure` / `action platformer` keep `Footprints`, and `Trivia`/`Vehicular combat` fall back to `CircleQuestionMark`/`CarFront`).

### Fixed
- Added word-boundary regex matching for short 1–3 letter acronyms in `genreIcons.ts` so `rts` no longer matches inside `Sports` (fixing `Deportivo` icon to `Football`).

## [1.16.3] - 2026-12-28

### Fixed
- Disabled and cleared **Finished On** (`finishedDate`) in `PlaylogFormModal` when status is `to_play`, matching the existing `startedDate` rule.

## [1.16.2] - 2026-12-28

### Changed
- Replaced the one-shot **Send unchecked new to Stash** action in `SteamImportModal` with per-row **Stash** (`Archivo`) checkboxes on `new` games not already in the Digital Stash, mutually exclusive with main catalog selection.
- Replaced the top button with **Mark unmarked for Stash** (`Marcar no seleccionados para Archivo`) to auto-check all `new` games not selected for the main catalog.
- Added **Move selected to Stash (N)** (`Mover seleccionados al Archivo (N)`) in the modal footer alongside **Import selected (N)**, showing both selection counts when Stash rows are checked.

## [1.16.1] - 2026-12-27

### Fixed
- In `SteamImportModal`, manually checking **Achievements** on a row with **Backlog** checked now previews (`+ start YYYY-MM-DD`) and applies the earliest unlocked achievement date even if the global **Estimate start date** checkbox is not toggled.
- When importing an achievement `startedDate` for a game that is not marked **Finished**, set backlog status to `on_hold` instead of `to_play` (both on create and when upgrading an existing `to_play` playlog) so `PlaylogFormModal` displays and preserves the date instead of disabling/clearing it.

## [1.16.0] - 2026-12-27

### Added
- Added **Digital Stash** (`Archivo Digital`, `#/stash`), a lightweight separate table (`stash_games`) for low-priority or freebie digital games kept outside the main catalog, stats, and cover cache.
- Added `GET /api/v1/stash-games`, `POST /api/v1/stash-games`, `POST /api/v1/stash-games/bulk`, `PATCH /api/v1/stash-games/:id`, and `DELETE /api/v1/stash-games/:id` endpoints with offline-first sync (`UPSERT_STASH_GAME`, `DELETE_STASH_GAME`, `tempStashIdMap`, `resolveStashId`).
- Added **Digital Stash** visibility toggle in **Options → Visible Views** and **Default landing view**.
- Added `StashTab.tsx` (search, store count pills, platform filter, sorting, **Bulk Paste** importer for GOG/Epic/Prime freebies, edit/delete) and `StashGameFormModal.tsx`.
- Added one-click **Move to Collection** (`promoteStashGameToCollection`), which links to an existing catalog game (or creates one), adds a `digital` copy (`price: 0`, `purchaseDate: addedDate`, notes preserved), and removes the stash row.
- Added a discreet **Digital Stash** match strip in **Quick Check** (`StoreTab.tsx`) shown only when actively searching and matches exist, with one-click promote.
- Integrated Digital Stash with `SteamImportModal`: shows **In Stash** badges on already-stashed games and adds **Send unchecked new to Stash** bulk button.

## [1.15.6] - 2026-12-27

### Fixed
- Added year-stripped fallback title matching (`stripReleaseYear`) in `matchSteamLibrary` so Steam games with a year suffix (e.g. `Age of Empires II (2013)`) match pasted purchase history entries without the year (e.g. `Age of Empires II 4-Pack`), properly populating `purchaseDate`, divided `price`, bundle `notes`, and backlog `addedDate`.
- Preserved `notes` when merging duplicate Steam purchase history entries.
- Disabled the **Started On** (`startedDate`) input in `PlaylogFormModal` when status is `to_play` so the UI clearly reflects that it stays `null` for unstarted games.

## [1.15.5] - 2026-12-27

### Changed
- Converted **Add data to backlog** in `SteamImportModal` from a single global checkbox into a per-game **Backlog** checkbox (unchecked by default on each row), so backlog syncing can be chosen individually per game.
- Per-row **Achievements** (`Trophy`) button, achievement date badge, **Finished** checkbox, and backlog preview tags now appear only for rows whose **Backlog** checkbox is checked; unchecking **Backlog** clears **Finished** for that row.
- Kept **Sync hours to backlog** and **Estimate start date (earliest achievement)** visible in the filter bar so they apply to all rows with **Backlog** checked.

## [1.15.4] - 2026-12-27

### Added
- Added a master **Add data to backlog** checkbox (unchecked by default) in `SteamImportModal` that gates all backlog syncing, sub-options (`Sync hours`, `Estimate start date`), and per-row **Achievements** / **Finished** controls.
- Surfaced actual Steam achievements API errors (e.g. `HTTP 404`, `Profile is not public`) on row badges instead of silently showing `No achievements`.

## [1.15.3] - 2026-12-27

### Added
- Added a per-game **Finished** checkbox (unchecked by default) in `SteamImportModal` so checking it marks the game as `completed` in the backlog and populates `finishedDate` from `lastPlayedDate` (or the latest unlocked achievement when `lastPlayedDate` is missing/invalid).
- Added stateless `POST /api/v1/metadata/steam/achievements` proxy endpoint (`metadata.ts`) returning `earliestDate`, `latestDate`, `unlockedCount`, and `totalCount` (API key is never persisted; excluded from `dataVersion` bumping).
- Added optional **Estimate start date (earliest achievement)** toggle and a per-game **Achievements** (`Trophy`) lookup button in `SteamImportModal` that displays the unlocked achievement date range and progress (`YYYY-MM-DD → YYYY-MM-DD (x/y)`) directly on each row.
- Made `store.steampowered.com/account/history/` clickable in the Steam purchase history hint to open in a new tab.

### Fixed
- Filtered bogus Steam `rtime_last_played` epoch timestamps (e.g. `1970-01-02`) before `2000-01-01` UTC in both API and UI, falling back to the latest unlocked achievement date when marking a game as finished.

## [1.15.2] - 2026-12-26

### Changed
- Compacted `PlaylogFormModal` (Backlog new & edit) into 2-column paired rows on mobile and desktop: `Platform | Date added`, `Started date | Ended date`, and `Hours | Score` (with `Status` full width above).
- Changed the `hoursPlayed` input from `step="0.5"` to `step="any"` so any decimal value (e.g. `28.7`) is accepted without validation errors.

## [1.15.1] - 2026-12-26

### Added
- Replaced line-based Steam purchase history parsing with a multi-line transaction block parser (`steamImport.ts`) that uses the final paid price and skips refunds, discounts, and payment metadata.
- Added support for **N-Packs** (divides paid price by pack count `2–12` and strips the `N-Pack` suffix), **DLC/add-on bundles** (keeps full price on base game and appends `includes <dlc>` to `notes` without misclassifying sequels like `II`/`III`/`2`), and **multi-game bundles** (splits paid price evenly across base games).
- Added preview and safe appending of bundle notes on Steam copy create/update in `SteamImportModal`.

## [1.15.0] - 2026-12-26

### Added
- Added **Options → Import from Steam** triage wizard (`SteamImportModal.tsx`) with smart 4-bucket matching (**Complete**, **Update**, **In DB (no Steam)**, **New**) so existing entries are skipped/updated safely and unwanted games stay unchecked by default.
- Added `POST /api/v1/metadata/steam/library` backend proxy (`metadata.ts`) supporting SteamID64, full Steam profile URLs, or vanity names via `ResolveVanityURL` (API key is never persisted on the server).
- Added client-side Steam Purchase History parser (`steamImport.ts`) supporting copy-pasted text from `store.steampowered.com/account/history/` (ES and EN dates/currencies, skipping refunds) or JSON arrays, filling only missing `purchaseDate` and `price` fields.
- Added optional backlog playtime syncing (`hoursPlayed`) and per-row manual link override picker (**Link** / **Treat as new** / **Auto**) to fix false title matches.
- Added bilingual `ES`/`EN` `steamImport.*` i18n labels.

## [1.14.4] - 2026-12-26

### Changed
- Compacted collection game form (`CollectionEntryFormModal`) into paired 2-column rows on mobile and desktop: `Platform` (full width), `Purchase date | Price`, `Format | Store`, and `Region | Condition`.

### Added
- Smart form defaults: changing **Format** to `digital` or `subscription` clears **Region** if untouched; selecting a PC-only digital store (**EA app / Origin**, **Epic Games Store**, **GOG**, **itch.io**, **Prime Gaming**, **Steam**, **Ubisoft Connect**) auto-selects **PC** if **Platform** is untouched.

## [1.14.3] - 2026-12-26

### Changed
- Exported shared `nextTempId()` and `hasNegativeRefs()` helpers in `offline-db.ts`.
- Moved `UPSERT_CATALOG_ENTITY` optimistic `lookupBundles` updates and `tempId` generation into `queueOrExecuteMutation`, removing duplicated logic from `CatalogEntityEditModal` and `CatalogTab` quick-add.
- Excluded `/api/v1/sync/push` from the global `onResponse` `bumpDataVersion()` hook and bumped only when `appliedIds.length > 0`.

### Fixed
- Made `/api/v1/sync/push` fail loud on unresolved negative IDs (without `tempId`) across `UPSERT_PLAYLOG`, `UPSERT_WANTED_GAME`, `UPSERT_COLLECTION_ITEM`, `UPSERT_CATALOG_ENTITY`, and `UPSERT_HALL_OF_FAME` instead of silently falling back to `INSERT`.
- Added API integration test asserting orphaned negative IDs and invalid catalog entity payloads are rolled back into `failed[]`.

## [1.14.2] - 2026-12-26

### Fixed
- Recorded `payload.tempId` and returned `assignedTempId` in `queueOrExecuteMutation` for `UPSERT_PLAYLOG`, `UPSERT_WANTED_GAME`, and `UPSERT_HALL_OF_FAME` creates so `WantedGameFormModal`, `PlaylogFormModal`, and `HallOfFameFormModal` reuse the exact same temporary ID instead of generating a second random ID.
- Skipped direct `PATCH` requests for negative temp IDs and removed `navigator.onLine` pre-checks for real IDs in those modals.

## [1.14.1] - 2026-12-26

### Fixed
- Updated `CatalogEntityEditModal.applyOptimisticLocalUpdate` to check `existingId !== 0` instead of `existingId > 0`, preventing offline-created catalog lookup entries (all 8 tables) from duplicating when edited before sync.
- Skipped direct `PATCH` requests for negative temp IDs and removed `navigator.onLine` pre-checks for real-ID saves in `CatalogEntityEditModal`.

## [1.14.0] - 2026-12-24

### Added
- Added `conditionIcons.ts` mapping condition IDs `1–7` to consistent Lucide icons across `ES` and `EN`, with bilingual keyword fallback rules for custom conditions.
- Replaced plain colored dots in `renderConditionBadge` with tinted `12px` icons.
- Added `Cloud` icon to digital ownership badges in `StoreTab`, `ExplorerTab`, and `CatalogGamesTable`.

## [1.13.2] - 2026-12-24

### Fixed
- Removed `navigator.onLine` pre-checks in `CatalogEnrichmentModal`, `CatalogGameFormModal`, and `queueOrExecuteMutation` so mobile browsers over Tailscale/VPN save immediately instead of queueing offline.
- Added `flushNeedsRerun` drain loop in `flushOfflineMutationQueue()` and skipped mutations already marked with `lastError`.
- Added HTTP status/body warning logs when `CatalogEnrichmentModal` falls back to the offline queue and bumped `PUT /override` timeout to `15s`.

## [1.13.1] - 2026-12-24

### Fixed
- Snapshotted the game list on mount in `CatalogEnrichmentModal` and mapped to live `catalogGames` so assigning filtered fields (e.g. genre while filtered by missing genre) does not shift indices or skip entries on **Save and Next**.
- Updated `PUT /api/v1/catalog/games/:id/override` to only update/cache `coverUrl` when it actually changed and run `cacheCoverImageToDisk()` in the background so saves return immediately without timing out.

## [1.13.0] - 2026-12-23

### Added
- Added **Sync Conflicts** panel in `OptionsModal` with **Retry all** and confirmed **Discard** actions, plus a conflict count badge on the header Options button.
- Added `POST /api/v1/metadata/covers/clean-orphans` and **Clean orphan images** button in Options.
- Added shared `ResolveCoversBatchResponse`, `SyncPushFailure`, `SyncPushResponse`, and `CatalogEntitySchemas` in `@videogames-db/shared`.

### Security
- Added SSRF guard (`isSafeRemoteImageUrl`) blocking non-`http(s)` schemes, local/internal/tailnet hostnames, and private/loopback/link-local/CGNAT IP ranges on cover proxy routes.
- Required `?u=` on `/api/v1/covers/game/:gameId` and `/api/v1/covers/item/:category/:id` to match the DB-stored URL (`403` otherwise).

### Performance
- Cached serialized JSON and pre-compressed gzipped `/api/v1/sync/snapshot` in memory per `userId:locale`, keyed by `dataVersion`.
- Excluded non-snapshot write endpoints (cover uploads, cache refresh, orphan cleanup, auth, `resolve-batch`) from the global `bumpDataVersion()` hook.

### Fixed
- Fixed **Options → Find missing covers** to read `data.resolved` instead of `data.results`.
- Wrapped each `/api/v1/sync/push` mutation and its `processed_mutations` claim in a per-mutation transaction, returning failures in `failed[]` instead of silently deleting them from the client queue.
- Validated `UPSERT_CATALOG_ENTITY` payloads with per-entity Zod schemas.
- Deleted cached cover files on collection item and catalog game deletes.
- Distinguished HTTP 4xx/5xx `SyncHttpError` from true offline/network failures with a separate rose **Sync Error** badge in the header.

## [1.12.5] - 2026-12-23

### Added
- Added bilingual genre icon dictionary (`genreIcons.ts`) and compact genre abbreviation badge (`genre.code`) with matching icon on Quick Check cards.

## [1.12.4] - 2026-12-23

### Changed
- Updated `favicon.svg` and the top-left header logo badge in `App.tsx` to a translucent indigo rounded badge with Lucide `Gamepad2` vector paths.

## [1.12.3] - 2026-12-23

### Changed
- Restyled the **Other filters** toggle button in `StoreTab`, `ExplorerTab`, and `CatalogTab` with an elevated button surface, subtle indigo border, shadow, leading `SlidersHorizontal` icon, and indigo-tinted chevron.

## [1.12.2] - 2026-12-23

### Changed
- Compacted `ExplorerTab` and `CatalogTab` toolbars with search above a `1/3–2/3` **Filters** and **Add** button row on mobile (single row on desktop) and `14px` Add button text.
- Removed redundant `Total` footer from `ExplorerTab` and `CatalogTab` toolbars.
- Balanced `PaginationBar` layout on mobile with full-width rows, compact page-size dropdown with `/ page` hint, tabular numbers, uniform `h-8 w-8` nav buttons, and hidden nav arrows when `totalPages <= 1`.

## [1.12.1] - 2026-12-23

### Added
- Added two-level collapsible filter panel and **Missing data** maintenance filter (cover, release date, genre, developer, publisher, short code, no EAN barcode) to **DB → Video Games** (`CatalogTab`).

## [1.12.0] - 2026-12-23

### Changed
- Reorganized **My Collection** (`ExplorerTab`) filters into a two-level collapsible panel matching Quick Check, with a symmetric `2×2` mobile grid and 8 secondary filters under **Other filters**.

## [1.11.0] - 2026-12-23

### Added
- Added two-level collapsible **Filters** and **Other filters** panel to **Quick Check** (`StoreTab`).

## [1.10.5] - 2026-12-22

### Fixed
- Fixed snapshot `ETag` race condition (storing `ETag` only after the IndexedDB transaction commits), added `cache: 'no-store'` on snapshot fetches, forced full pull on manual sync, and exposed `ETag` in CORS headers.

## [1.10.3] - 2026-12-19

### Fixed
- Added offline photo capture support and clickable cover preview in the collection item modal.

## [1.10.2] - 2026-12-19

### Added
- Added **EAN Barcodes** DB sub-tab (hidden by default, toggleable in Options), barcode edit modal, game barcodes dialog, and offline delete sync.

## [1.9.2] - 2026-12-19

### Added
- Prefilled **New Catalog Game** title field from the DB search box when creating a game.

## [1.9.1] - 2026-12-18

### Added
- Marked matching **Wanted** entries as purchased when adding a game from **Quick Check** or **Barcode Scanner**.

## [1.9.0] - 2026-12-18

### Added
- Added **Wanted Alert** highlighting with `maxPrice` budget on **Quick Check** cards and **Barcode Scanner** hits.

## [1.8.2] - 2026-12-18

### Fixed
- Sorted catalog link search results alphabetically in the **Wanted Game** modal.

## [1.8.1] - 2026-12-18

### Fixed
- Unified Wikipedia parser date extraction across basic and extended editing forms (handling `WW:` dates and selecting the first date per region).
- Added cover image lightbox dialogs to basic and extended catalog editing forms.
- Handled mobile Back button navigation cleanly inside the extended editing form.

## [1.8.0] - 2026-12-16

*(First explicitly versioned release.)*

### Added
- Client-side Google Drive backup/restore (`drive.file` scope).
- Unified **Export all / Restore all** JSON backup.
- Updated `README.md`, `AGENTS.md`, `docs/API_CONTRACTS.md`, `docs/DATABASE_AND_MIGRATION.md`, and `docs/FRONTEND_AND_OFFLINE_PWA.md`.

### Changed
- Removed redundant `wishlist` category across `@videogames-db/shared`, `apps/api`, and `apps/web`.

## [Pre-1.8.0] - 2026-12-01 to 2026-12-15

*(Consolidated commit history prior to introducing explicit `X.Y.Z` versioning.)*

### Added
- **2026-12-15**: SVG console logos inside platform badges (`acc356f`); **Wanted** history retention linking purchased entries to collection copies via `purchased_game_entry_id` (`6986fc8`); **Reset code** barcode re-linking (`cfc74e1`); updated feature docs and `AGENTS.md` (`a0e851b`).
- **2026-12-14**: Independent two-column **Catalog Data Assistant** (`CatalogEnrichmentModal`, `a8913d4`), mobile side-by-side layout (`f9c98db`), and `AGENTS.md` (`3a2827c`).
- **2026-12-13**: JSON database/collection export & restore UI (`36c50bf`); graceful `SIGINT`/`SIGTERM` shutdown for PGlite (`0f6aece`); Lucide icons on collection category tabs (`dce3e21`).
- **2026-12-12**: **Hall of Fame** section linked to collection game entries (`74a8272`); expandable collection copy sub-rows in DB games table (`34443f4`); DB ID badges across all DB sub-tabs (`64bc9bf`).
- **2026-12-10**: Client-side Wikipedia & Wikidata auto-fill for catalog games (`2d1f75b`); delete buttons for collection/catalog items (`7fe0c4b`).
- **2026-12-09**: `stores.is_digital` flag filtering stores for digital/subscription entries (`27856dd`).
- **2026-12-08**: Quick **Add to collection** button on DB game rows (`5b2f1fa`).
- **2026-12-07**: **Options** modal with view visibility, defaults, DB IDs, and date format (`0dc61a9`); camera/file photo uploads (`fa775b4`); monthly/yearly spending analytics charts (`cb09de8`); JSON/CSV/custom TSV exports (`f8c86e5`); backlog `addedDate` sort, random picker, and duplicate entry shortcut (`98e4447`); backlog `addedDate` and default `PAL-ESP` region (`01e530e`); mobile Back-button modal handling (`87e3067`).
- **2026-12-06**: Per-item image URLs, WebP disk caching, IMDb cover search, and category thumbnail shapes (`0b22c03`); mini backlog status badge on Quick Check cards (`cbeeeef`); quick **Edit Playthrough** action (`ad27bf7`).
- **2026-12-05**: EAN barcode scanner refinement (`f74d183`); Quick Check infinite scrolling with floating scroll-to-top button (`dd71005`).
- **2026-12-04**: Offline queuing and IndexedDB updates across catalog, collection, barcode, and backlog mutations (`05f7cbb`); Developer/Publisher overrides and Access export merge (`8aeeb1b`); Quick Check pagination (`526f90b`).
- **2026-12-03**: **Wanted Games** view, API, offline sync, and Purchased workflow (`32ab49b`); 5-option ownership filter (`13ab8d9`); offline Analytics & Public Profile computation (`6b4cc15`); collision-safe Access import & reverse Access sync (`7b583a1`); single-port PWA serving and reachability detection (`d370e1d`).
- **2026-12-02**: Digital/subscription ownership, Trello backlog import, manual ordering, and search performance fixes (`4a5377f`).
- **2026-12-01**: Initial **GameVault** bilingual (`ES`/`EN`) offline-first PWA and Fastify v5 + Drizzle ORM + PGlite REST API migrated from `Videojuegos.accdb` (`c73929c`).

### Changed / Refactored
- **2026-12-13**: Split `CatalogTab` into `CatalogGamesTable` and `CatalogEntityTables` (`4ab2c7f`), `CollectionItemFormModal` into `CatalogGameFormModal` and `CollectionEntryFormModal` (`72eb3f0`), and `playlogs` / `hallOfFame` routes out of `collection.ts` (`0c078a0`).
- **2026-12-02**: Split `App.tsx` into lazy-loaded hash-routed tabs (`aae6e2b`).

### Fixed
- **2026-12-13**: Resolved temporary negative IDs across all offline sync mutations (`bf85b42`); Wikipedia candidate scoring (`e048b2b`); `GameCoverThumbnail` fallback and `familyShared` label in DB games table (`aafbdd9`).
- **2026-12-12**: Prevented non-game items from overwriting game entries and bumped ETag on delete (`f5e489b`); resolved temporary negative catalog entity IDs during offline sync (`ffc528f`); responsive filter toolbar wrapping (`0f274ac`).
- **2026-12-10**: Prevented duplicate offline syncs (`7fe0c4b`); improved Wikipedia Infobox parsing, multi-platform detection, and genre matching (`ea2d16a`).
- **2026-12-08**: Persisted entity/platform overrides and offline cover search fallbacks (`b068608`).
- **2026-12-07**: Prevented developer and company selects from overflowing container (`66b60cb`).
- **2026-12-05**: Fixed offline extras/dates/covers, sync push isolation, and oldest-purchase sort (`2e47f5d`); centered form modals on mobile (`46d8426`).
- **2026-12-04**: Prevented mobile modal clipping and background scroll-bleed (`6ef7949`).
