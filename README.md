# GameVault — Multilingual Mobile-First Video Game Collection Manager (PWA & API)

GameVault modernizes a legacy **Microsoft Access** video game collection database (my own `Videojuegos.accdb`) into a multi-user, bilingual (**Spanish & English**), offline-first **Progressive Web Application (PWA)** backed by a TypeScript REST API and **PostgreSQL (via Drizzle ORM)**.

Built specifically for collectors both **at home on desktop** and **on the go inside physical stores** (where cellular reception is often weak or unavailable), GameVault caches the entire catalog and collection locally in **IndexedDB (`Dexie.js`)** for instant `<5ms` offline ownership checks, barcode scanning, and queued offline additions.

---

## Key Features

- **Quick Check (`Consulta rápida` / `Quick Check`)**:
  - Instant offline-first fuzzy search by localized title (`ES`, `EN`, `JA`), short code / abbreviation (`Diminutivo`, e.g., `D2:LoD`, `LAN`), franchise/series, or platform, with sorting by **Last Copy Bought** (default), **Launch Date (EU)**, or **Name**.
  - Blurred cover art background on each game card (`filter: blur(2px)`, `66%` opacity) with regional launch dates displayed in **`EU -> USA -> JP`** order.
  - In-browser **EAN-13 / UPC-A Barcode Scanner** (`html5-qrcode`) connected to a shared barcode registry.
  - Immediate visual ownership status badges:
    - **Owned on This Platform** (Green)
    - **Owned on Another Platform** (Amber — lists every platform owned)
    - **Family / Household Copy (`Familia`)** (Blue)
    - **Not in Collection** (Neutral)
  - Displays owned ancillary items linked to that game (*Steelbooks*, *Strategy Guides*, *Artbooks*, *NFC Figures*), current backlog/playthrough status badge on the Trophy button, and quick **Hall of Fame (`Crown`)** induction.
  - **Hide Prices (Discreet Mode)** toggle to mask all euro values when showing your phone screen in a store.
  - **Include Family (`Familia`)** toggle to include or exclude family-shared items from searches and totals.
- **Hall of Fame (`Salón de la Fama` / `Hall of Fame`)**:
  - Dedicated showcase linked to specific owned copies (`game_entries.id`) with a **Top 3 Podium** and **Honor Roll Gallery**, manual ordering (`#1`, up, down), blurred cover/copy photo backgrounds, backlog scores, personal quotes (`reason`), and full copy metadata (platform, `CE`, condition, region, store, purchase date, price, notes).
- **Backlog & Playthrough Tracker (`Backlog y Jugados` / `Backlog & Played`)**:
  - Tracks games across 6 color-coded statuses: **Pendiente (`To Play`)**, **Jugando (`Playing`)**, **Completado (`Completed`)**, **★ Al 100% / Platino (`100% / Mastered`)**, **Pausado (`On Hold`)**, and **Abandonado (`Dropped`)**.
  - Records **Added On (`Añadido el`)**, **Platform played on**, **Started On (`Empezado el`)**, **Finished On (`Terminado el`)**, **Hours Played (`Horas`)**, **Score (`0.0–10.0` with `0.5` steps)**, manual priority ordering, and a free-text **Comments / Review** section.
  - Supports multiple playthroughs per game and live summary metrics (**Total Hours Played** and **Average Score**).
- **Wanted List (`Buscados` / `Wanted`)**:
  - Dedicated tracker (`wanted_games`) for games you are actively hunting, with platform, max target budget, added date, and one-click conversion into a collection purchase.
- **Multi-Source Cover Art, WebP Disk Cache & Camera/File Upload (`sharp`)**:
  - Multi-source cover resolver querying **Google / IMDb**, **Libretro Boxart CDN**, **Wikipedia (`ES` & `EN`)**, and **Steam Store Search** (plus optional **RAWG** / **IGDB**) with client-side fallback when the API is unreachable offline.
  - Automatically resizes/compresses cached game covers and uploaded collection item photos to **WebP** (`apps/api/data/covers/game-<id>-<urlhash>.webp`, `item-<cat>-<id>-<urlhash>.webp`, and `uploaded-<hash>.webp`) with 7-day browser caching (`ETag` + `Cache-Control`).
  - Client-side **Wikipedia Metadata Auto-Fill** (`wikipediaLookup.ts`) in the catalog game form to populate English/Spanish/Japanese titles, regional release dates, platform (`multi` or single), series, developer, and publisher.
- **All 9 Collection Categories**:
  - Dedicated relational tables and tailored UI columns matching the exact schema of each legacy Access table, plus **Physical / Digital / Subscription** formats and **Digital Marketplace** filtering (`stores.is_digital`):
    1. **Video Games (`EntradaVideojuego` — 4,027 records)** — includes `Platform`, `Format` (`Physical` / `Digital` / `Subscription`), `Market / Region`, `Collector's Edition` (`EdicionEspecial`), `Purchase Date`, `Store`, `Condition`, `Price`, `Family Shared`, `Notes`, and custom item image.
    2. **Consoles (`EntradaPlataforma` — 176 records)**
    3. **Controllers (`Mandos` — 229 records)** — includes `Included with Console`
    4. **Accessories (`Accesorios` — 84 records)** — includes `Included with Console`
    5. **Emulation Consoles (`ConsolaEmuladora` — 14 records)**
    6. **NFC Figures (`Figura NFC` — 261 records)** — Amiibo, Disney Infinity, LEGO Dimensions (`NFC Type`, `NFC Series`, `Linked Game`)
    7. **Steelbooks (`Steelbooks` — 86 records)** — includes `Included with Game` (`ConJuego`)
    8. **Strategy Guides (`Guia` — 99 records)** — includes dedicated sortable `Language` (`Idioma`) column
    9. **Artbooks (`Libro de Arte` — 83 records)** — includes `Linked Game`
- **Interactive Sorting & Official Hardware/Flag Color Schemes**:
  - Every column across all collection and catalog tables is interactively sortable (`asc` / `desc`) with null-last ordering and semantic condition grade ordering (`1..7`).
  - **Official Platform Hardware Colors** across all 38 platforms (e.g., Xbox 360 green, GameCube indigo purple, PSP piano black, Nintendo DS metallic silver-grey, Nintendo Switch neon red, PS2/PS4 blues, PS5 white & blue, Dreamcast orange, Neo Geo black & gold, Atari 2600 woodgrain amber).
  - **Region (`Mercado`) Flag Gradients** (`PAL-ESP` Spanish flag gradient, `PAL-UK` Union Jack, `USA` Stars & Stripes, `JP` Rising Sun, `PAL-FR`, `PAL-IT`, `PAL-DE`, `PAL-otro`, `Asia`).
  - **Semantic Condition (`Estado`) Badges** from `1: Nuevo (precintado)` (teal-emerald) to `7: Muy mal` (dark crimson).
- **Hybrid Shared Catalog + Per-User Overrides & Split Regional Launch Dates**:
  - Shared base catalog (`2,565` games, `38` platforms, `337` series, `292` developers, `63` companies, `75` bilingual genres, `53` stores, `3` NFC types, `31` NFC series) with full creation, inline row editing, optional delete guard, and **expandable collection copy sub-rows** in **DB -> Video Games**.
  - **Three Regional Launch Dates** (`releaseDateJp`, `releaseDateUs`, `releaseDateEu`) on both **Platforms** and **Games**.
  - Per-user override layer (`user_game_overrides`) allowing any user to customize titles, localized names, short codes, cover art, or regional launch dates without mutating other users' catalog view.
- **Full Bilingual Support (`ES` / `EN`)**:
  - Instant UI language switching (`react-i18next`), bilingual lookup tables (`Estado`, `Mercado`, `Generos`), localized game titles (`localizedTitles: { es, en, ja, aliases }`), and locale-aware form field ordering (`ES`: Spanish -> English -> Japanese & EU -> USA -> JP; `EN`: English -> Spanish -> Japanese & USA -> EU -> JP).
- **Options, Backups, Steam Import & Spending Analytics**:
  - **Options Modal**: Customize language, default landing tab, visible navigation tabs, visible Collection & DB sub-tabs, header button visibility, new-entry defaults (default store/region/date format), subtle DB ID labels, catalog delete toggle, **JSON (collection / database / all data) / CSV / Tab-Separated Physical Games CSV** backups, **Google Drive Backup & Restore**, **Steam Library Import** (selective triage with purchase history matching), **Sync Conflicts** panel, and **Cover Cache Maintenance** (`Search missing covers` / `Refresh disk cache` / `Clean orphan images`).
  - **Spending Analytics**: Yearly, monthly, platform, store, and category-level spending breakdowns (`2011`–`2026+`) replacing legacy Access queries.
  - **Public Read-Only Profile**: Public collection showcase (`/u/:username`) that automatically strips purchase prices, stores, and private notes at the API boundary.

---

## Architecture & Tech Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Monorepo** | npm Workspaces (`packages/shared`, `apps/api`, `apps/web`) | End-to-end TypeScript type safety & shared Zod contracts |
| **Database** | **PostgreSQL** (`@electric-sql/pglite` locally / Neon or Supabase in cloud) | Zero-install embedded Postgres for local dev; standard Postgres in production |
| **ORM** | **Drizzle ORM** (`drizzle-orm`) | Type-safe SQL queries, schema definitions, and JSONB support |
| **Backend API** | **Fastify 5** + `@fastify/jwt` + `@fastify/cors` + `bcryptjs` | High-performance REST API, JWT auth, delta sync, and IGDB proxy |
| **Frontend PWA** | **React 19** + **Vite 6** + **Tailwind CSS 4** + `vite-plugin-pwa` | Mobile-first responsive UI with Workbox service worker precaching |
| **Offline Engine** | **Dexie.js** (IndexedDB) | Local-first catalog/collection snapshot storage & offline mutation queue |
| **i18n** | **i18next** + **react-i18next** | Runtime Spanish (`es`) and English (`en`) localization |
| **Testing** | **Vitest** | Full-stack integration testing against in-memory PGlite migrations |

---

## Repository Structure

```text
videogames_db/
├── Videojuegos.accdb                 # Source Microsoft Access database (20 tables)
├── package.json                      # Root monorepo workspace scripts
├── tsconfig.base.json                # Shared TypeScript compiler configuration
├── scripts/
│   └── export-access-to-json.ps1     # PowerShell OLEDB exporter (Access -> UTF-8 JSON)
├── docs/
│   ├── API_CONTRACTS.md              # Detailed REST API endpoint contracts & payloads
│   ├── DATABASE_AND_MIGRATION.md     # PostgreSQL schema, ER diagram & Access ETL guide
│   └── FRONTEND_AND_OFFLINE_PWA.md   # IndexedDB offline sync, i18n & badge color system
├── packages/
│   └── shared/                       # @videogames-db/shared
│       └── src/schemas/index.ts      # Zod validation schemas & bilingual lookup dictionaries
└── apps/
    ├── api/                          # @videogames-db/api (Fastify + Drizzle ORM)
    │   ├── src/
    │   │   ├── db/
    │   │   │   ├── schema.ts         # 25 PostgreSQL table definitions
    │   │   │   └── client.ts         # Dual PGlite / PostgreSQL connection factory
    │   │   ├── routes/
    │   │   │   ├── auth.ts           # Multi-user registration, login & preferences
    │   │   │   ├── catalog.ts        # Hybrid catalog, overrides & lookup CRUD/PATCH/DELETE
    │   │   │   ├── collection.ts     # 9 categories, playlogs & hall-of-fame
    │   │   │   ├── wanted.ts         # Wanted/searched games CRUD
    │   │   │   ├── analytics.ts      # Yearly, monthly, platform, store & category stats
    │   │   │   ├── sync.ts           # Offline snapshot pull, idempotent push & JSON restore endpoints
    │   │   │   ├── metadata.ts       # WebP cover cache, uploads, barcodes & IGDB proxy
    │   │   │   └── public.ts         # Price-stripped public profile endpoint
    │   │   ├── scripts/
    │   │   │   ├── import-access.ts  # Idempotent PostgreSQL seeder from Access JSON export
    │   │   │   └── export-to-access.ts # Reverse sync exporter (App -> Access JSON)
    │   │   ├── server.ts             # Fastify app builder
    │   │   └── index.ts              # HTTP server entrypoint (default port 3001)
    │   └── test/
    │       └── api.test.ts           # Vitest integration & migration verification suite
    └── web/                          # @videogames-db/web (React 19 + Vite PWA)
        └── src/
            ├── context/AppDataContext.tsx # Global offline-first state, sync & modal triggers
            ├── db/offline-db.ts      # Dexie.js IndexedDB schema & sync queue manager
            ├── hooks/useHashRoute.ts # Hash-based tab & filter routing
            ├── i18n/index.ts         # Complete ES & EN translation dictionaries
            ├── utils/
            │   ├── badges.ts         # Platform hardware, region flag & condition styles
            │   ├── export.ts         # JSON (collection / database / full), CSV & tab-separated CSV exports
            │   ├── google-drive.ts   # Client-side Google Drive backup & restore (GIS OAuth)
            │   ├── steamImport.ts    # Steam purchase history parser & 4-bucket title matcher
            │   └── wikipediaLookup.ts # Client-side ES/EN Wikipedia metadata extractor
            ├── components/           # Modals (Collection/Catalog, Playlog, Wanted, Hall of Fame, Options, SteamImport, Scanner, catalog-assistant/)
            ├── tabs/                 # Lazy-loaded tab views (Store, Explorer, Backlog, HallOfFame, Wanted, Catalog, Analytics, Public)
            └── App.tsx               # App shell, navigation & modal history/back-button handling
```

---

## Getting Started

### Prerequisites
- **Node.js** `>= 20.0.0` (tested with Node.js v26)
- **Windows PowerShell** with `Microsoft.ACE.OLEDB.12.0` (only required when re-exporting directly from `Videojuegos.accdb`; the exported JSON files in `apps/api/data/access-export/` can be imported on any OS).

### 1. Install Dependencies
```powershell
npm.cmd install
```

### 2. Export & Migrate Data from `Videojuegos.accdb`
If you update `Videojuegos.accdb` and want to refresh the JSON export and re-seed the local PostgreSQL (`PGlite`) database:

```powershell
# Step A: Export all 20 tables from Videojuegos.accdb to apps/api/data/access-export/*.json
npm.cmd run db:export-access

# Step B: Import all 20 tables into PostgreSQL (idempotent, collision-safe ID remapping)
npm.cmd run db:import-access

# Reverse Sync (App -> Videojuegos.accdb, close Access first):
# Step A: Export PGlite tables to apps/api/data/access-sync-out/*.json
npm.cmd run db:export-to-access
# Step B: Preview (-DryRun) or apply changes to Videojuegos.accdb (with automatic backup & collision log)
npm.cmd run db:sync-to-access -- -DryRun
```

### 3. Run the Application in Development Mode
Open two terminals at the project root:

```powershell
# Terminal 1: Start the Fastify Backend API on http://localhost:3001
npm.cmd run dev:api

# Terminal 2: Start the Vite React PWA on http://localhost:5173
npm.cmd run dev:web
```
*(The Vite dev server automatically proxies `/api/*` requests to `http://localhost:3001`.)*

### 4. Run Tests & Production Build
```powershell
# Run the Vitest migration & API integration test suite
npm.cmd test

# Typecheck all workspaces and build the production PWA bundle
npm.cmd run build
```

### 5. Run Single-Port Production Server & Install Phone PWA (Tailscale Serve)
Once `npm.cmd run build` has generated `apps/web/dist`, the Fastify API server automatically serves the built PWA at `/` alongside `/api/v1/*`:

```powershell
# Start the combined API + PWA server on http://localhost:3001
npm.cmd start
```

To install and use the app on your phone over private **HTTPS** (required for PWA installation and camera barcode scanning) without exposing ports to the public internet:

1. Install **Tailscale** on your PC and phone (signed into the same account) with **MagicDNS** and **HTTPS Certificates** enabled.
2. Expose port `3001` privately on your tailnet:
   ```powershell
   tailscale serve --bg http://localhost:3001
   ```
3. Open the resulting `https://<your-pc>.<tailnet>.ts.net` URL in Chrome on Android, tap **Install app**, and tap **Sync** once to cache your collection in IndexedDB.
4. You can then browse, search, add/edit game copies, and update backlog playlogs offline; tap **Sync** later when connected to your PC's server to push queued changes and pull updates.

---

## Steam Library Import

GameVault includes a selective **Steam Library Import** wizard (`Options → Import from Steam`) designed so you can safely keep your Steam library in sync **without** duplicating existing games, overwriting manual data, or importing unwanted bundle filler.

### Prerequisites
1. **Steam Web API Key** *(free)* — generate one at `https://steamcommunity.com/dev/apikey`.
   - Your API key is **never stored on the server**; the backend only forwards it to Steam's API through the stateless `POST /api/v1/metadata/steam/library` proxy (to avoid browser CORS errors).
   - For convenience, the browser can remember your key and SteamID in `localStorage` on that device.
2. **SteamID64, profile URL, or vanity name** — e.g. `76561198...`, `https://steamcommunity.com/id/yourname`, or `yourname` (vanity names are automatically resolved via `ResolveVanityURL`).
3. **Public Game details** — in Steam, open **Profile → Edit Profile → Privacy Settings** and temporarily set **Game details** to **Public** so `GetOwnedGames` returns your library.

### Step-by-Step Usage
1. Open **Options → Import from Steam** (`SteamImportModal`).
2. Enter your **Steam API Key** and **SteamID64 / profile name**.
   - **Platform (PC)** and **Store (Steam)** are auto-detected from your database; adjust them only if they have custom names in your DB.
3. *(Optional)* Expand **Paste Steam purchase history** to pull **purchase dates** and **prices** (Steam's Web API does not expose them):
   - Open `https://store.steampowered.com/account/history/` in your browser.
   - Scroll down and click **Load More Transactions** (*Cargar más transacciones*) until older purchases are loaded.
   - Select the rows with your mouse (or press **`Ctrl+A` → `Ctrl+C`**) and paste (`Ctrl+V`) the plain text into the box. Both **English** (`Jan 14, 2024`, `$7.49`) and **Spanish** (`14 ene 2024`, `7,49€`) formats are supported, as well as JSON arrays. Refund lines are skipped automatically.
   - The counter next to the toggle (`(N)`) confirms how many purchase entries were parsed.
4. Click **Fetch Library**. GameVault matches every Steam game against your catalog and collection (stripping `™`/`®`, punctuation, diacritics, and common edition suffixes) and sorts them into **4 buckets**:

| Bucket | Meaning | Default Selection | What Happens on Import |
| :--- | :--- | :--- | :--- |
| **Complete** | Already owned on Steam/PC with cover, date, price, and playtime up to date | Disabled (skipped) | Nothing — already complete |
| **Update** | Already owned on Steam/PC, missing cover, date, price, or has higher Steam playtime | **Checked** | Fills **only missing fields** (never overwrites values you entered manually) |
| **In DB (no Steam)** | Matched an existing catalog game, but no Steam/PC digital copy exists yet | **Checked** | Adds a `digital` PC / Steam copy (and fills missing cover/hours) |
| **New** | No match found in your catalog | **Unchecked** | Creates a new catalog game with Steam's vertical cover (`library_600x900_2x.jpg`) + a `digital` PC / Steam copy |

5. **Triage before importing**:
   - Use the bucket pills, **search box**, **Only played (> 0h)** checkbox, and **Sort (Playtime / Title)** to focus on the games you actually want.
   - Toggle **Sync hours to backlog** if you want Steam's `playtime_forever` written into `game_playlogs.hoursPlayed` (only when blank or higher than the existing value).
   - Toggle **Estimate start date (earliest achievement)** to populate blank `startedDate` fields using the game's first unlocked achievement (via stateless `POST /api/v1/metadata/steam/achievements`). You can also click the **Achievements** trophy button on any row to preview its earliest/latest achievement dates and progress immediately.
   - Check the per-game **Finished** checkbox (unchecked by default) only for games you have completed; it marks the backlog entry as `completed` and sets `finishedDate` from Steam's `lastPlayedDate` (ignoring bogus epoch dates before `2000-01-01` and falling back to the latest unlocked achievement date).
   - **Fix false matches**: click the **Link** button on any row (even **Complete** rows) to:
     - **Search & select** a different existing game in your DB.
     - Click **Treat as new** to unlink a wrong auto-match (e.g. `Age of Empires: Definitive Edition` matching `Age of Empires Complete`) and create it as its own catalog entry.
     - Click **Auto** to revert to automatic matching.
6. Review the indigo change preview on each checked row (e.g. `+ Steam digital copy · + 2024-01-14 · + 7.49€ · + 12.3h`), then click **Import selected (N)**.
   - When finished, GameVault triggers a full sync, refreshes IndexedDB, and displays a summary of created games, added copies, updated entries, updated playlogs, and any errors.

---

## Digital Stash (`Archivo Digital`)

Keep hundreds of freebies or low-priority digital titles (Steam, Epic Games Store, GOG, Prime Gaming, itch.io) **outside** your main catalog, stats, cover cache, and Missing Data lists using the **Digital Stash** view (`#/stash`, toggleable in **Options → Visible Views**).

- **Add individually** (`title`, `store`, `platform`, `addedDate`, `externalAppId`, `notes`) or use **Bulk Paste** to import one title per line (duplicates per store/AppID are skipped automatically).
- **Discreet Quick Check lookup**: Searching in **Quick Check** reveals a compact **Also in your Digital Stash** strip only when there are matches, so you can verify ownership without cluttering browse views.
- **Move to Collection (Promote)**: Click **Move to Collection** on any stash row (or from the Quick Check strip) to match an existing catalog game (or create one), add a `digital` copy (`price: 0`, `purchaseDate: addedDate`, notes preserved), and remove it from the stash — offline-safe.
- **Steam Importer integration**: Games already in the Stash display an **In Stash** badge in `SteamImportModal`, and **Send unchecked new to Stash** archives unwanted filler games in one click.

---

## Environment Variables

No `.env` file is required for local development—by default, the API persists data to an embedded PostgreSQL instance at `apps/api/data/pglite`.

For production deployment or external IGDB metadata enrichment, you can configure the following environment variables:

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3001` | Port for the Fastify API server |
| `DATABASE_URL` | *(uses local PGlite)* | Standard PostgreSQL connection string (e.g., `postgresql://user:pass@host/db` for Neon/Supabase) |
| `PGLITE_DATA_DIR` | `apps/api/data/pglite` | Directory path for embedded PGlite storage (use `memory://` for ephemeral in-memory testing) |
| `JWT_SECRET` | `gamevault-local-dev-secret-key-2026` | Secret key used to sign JWT authentication tokens |
| `TWITCH_CLIENT_ID` | *(optional)* | Twitch Developer Client ID for live IGDB cover art & regional release dates |
| `TWITCH_CLIENT_SECRET` | *(optional)* | Twitch Developer Client Secret for IGDB OAuth token generation |

---

## Detailed Technical Documentation

For deep-dive architectural references and maintenance guides, see:
- **[API Contracts & Endpoint Reference](file:///c:/Users/mmira/Dev/videogames_db/docs/API_CONTRACTS.md)** — Complete REST API documentation (`/api/v1/*`), query parameters, and payload schemas.
- **[Database Schema & Access Migration Guide](file:///c:/Users/mmira/Dev/videogames_db/docs/DATABASE_AND_MIGRATION.md)** — Full 25-table PostgreSQL schema, Access `.accdb` table mapping, reverse sync, and hybrid catalog override design.
- **[Frontend PWA, Offline Sync & Styling Guide](file:///c:/Users/mmira/Dev/videogames_db/docs/FRONTEND_AND_OFFLINE_PWA.md)** — IndexedDB (`Dexie.js`) offline synchronization lifecycle, bilingual i18n architecture, and official platform/region/condition badge color palettes.
