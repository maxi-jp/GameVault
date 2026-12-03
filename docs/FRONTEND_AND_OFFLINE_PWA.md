# Frontend PWA, Offline Sync & Visual Badge System (`@videogames-db/web`)

This document covers the internal design of the React 19 + Vite PWA in `apps/web`.

---

## 1. Offline-First Architecture (`Dexie.js` IndexedDB)

File: [apps/web/src/db/offline-db.ts](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/db/offline-db.ts)

To ensure the app works reliably inside physical stores with poor or zero cellular coverage, the frontend uses a local IndexedDB database (`GameVaultOfflineDB`) managed by **Dexie.js** with four object stores:

1. `catalogGames`: Caches all 2,565+ catalog games with resolved per-user overrides and localized titles (`es`, `en`, `ja`).
2. `gameEntries`: Caches all 4,027+ owned video game copies.
3. `lookupBundles`: Caches a single `'current'` bundle containing all `platforms`, `genres`, `conditions`, `markets`, `stores`, `series`, `companies`, `developers`, `nfcFigureTypes`, `nfcFigureSeries`, `barcodes`, `ancillaryCountsByGame` (counts of owned steelbooks, guides, artbooks, and NFC figures per game), and `wishlistGameIds`.
4. `mutationQueue`: Stores pending offline writes (`CREATE_GAME_ENTRY`, `UPDATE_GAME_ENTRY`, `CREATE_WISHLIST_ITEM`, `LINK_BARCODE`, `UPSERT_PLAYLOG`, `DELETE_PLAYLOG`) keyed by a unique `clientMutationId`.

### Sync Lifecycle
- On startup (and whenever the browser fires the `window.onLine` event or the user clicks the top-bar sync badge), `syncSnapshotFromServer(locale)` first flushes any pending entries in `mutationQueue` via `POST /api/v1/sync/push`, then downloads a fresh snapshot from `GET /api/v1/sync/snapshot` and populates IndexedDB inside a single atomic read-write transaction.
- When the user adds a new game purchase while offline, `queueOrExecuteMutation()` immediately inserts an optimistic entry with a negative temporary ID into `offlineDb.gameEntries` so subsequent in-store searches immediately show the newly bought game as **Owned**.

---

## 2. Category-Tailored Collection Explorer & Instant Sorting

File: [apps/web/src/App.tsx](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/App.tsx)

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

### Backlog & Playthrough Tracker (`Backlog y Jugados` / `Backlog & Played`)
- Dedicated tab and modal ([PlaylogFormModal.tsx](file:///c:/Users/mmira/Dev/videogames_db/apps/web/src/components/PlaylogFormModal.tsx)) for tracking playthroughs across 6 statuses (`to_play`, `playing`, `completed`, `mastered`, `on_hold`, `dropped`), with start/finish dates, platform played on, hours played, `0.0–10.0` score (`0.5` step), and personal review comments.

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

### Official Platform Hardware Color Palette (`getPlatformBadgeStyle`)
Maps all 38 platform abbreviations (`X360`, `XBOX`, `XONE`, `XS`, `NDS`, `3DS`, `NGC`, `NES`, `SNES`, `N64`, `WII`, `WIIU`, `NS`, `NS2`, `GB`, `GBC`, `GBA`, `PSP`, `PSX`, `PS2`, `PS3`, `PS4`, `PS5`, `PS VITA`, `SMS`, `SMD`, `SS`, `DC`, `GG`, `PC`, `NG`, `AJ`, `A2600`, `A5200`, `A7800`, `N-GAGE`, `EC`, `MULTI`) to their authentic hardware colors.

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
