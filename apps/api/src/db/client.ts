import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePglite, type PgliteDatabase } from 'drizzle-orm/pglite';
import { drizzle as drizzlePostgres } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_PGLITE_DIR = path.resolve(__dirname, '../../data/pglite');

export type AppDatabase = PgliteDatabase<typeof schema>;

let dbInstance: AppDatabase | null = null;
let pgliteClient: PGlite | null = null;
let dataVersion = Date.now();

export function getDataVersion(): number {
  return dataVersion;
}

export function bumpDataVersion(): number {
  dataVersion += 1;
  return dataVersion;
}

export const INIT_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  preferred_locale TEXT NOT NULL DEFAULT 'es',
  hide_prices_by_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_public_profile BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS companies (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  website_url TEXT,
  created_by_user_id INTEGER REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS developers (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  website_url TEXT,
  created_by_user_id INTEGER REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS platforms (
  id SERIAL PRIMARY KEY,
  abbreviation TEXT NOT NULL,
  name TEXT NOT NULL,
  company_id INTEGER REFERENCES companies(id),
  release_date_jp TEXT,
  release_date_us TEXT,
  release_date_eu TEXT,
  generation INTEGER
);

CREATE TABLE IF NOT EXISTS genres (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL,
  name_es TEXT NOT NULL,
  name_en TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS conditions (
  id SERIAL PRIMARY KEY,
  name_es TEXT NOT NULL,
  name_en TEXT NOT NULL,
  grade_order INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS markets (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL,
  name_es TEXT NOT NULL,
  name_en TEXT NOT NULL,
  region_group TEXT NOT NULL DEFAULT 'EU'
);

CREATE TABLE IF NOT EXISTS stores (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  website_url TEXT,
  is_digital BOOLEAN NOT NULL DEFAULT FALSE,
  created_by_user_id INTEGER REFERENCES users(id)
);

ALTER TABLE stores ADD COLUMN IF NOT EXISTS is_digital BOOLEAN NOT NULL DEFAULT FALSE;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM stores WHERE is_digital = TRUE) THEN
    UPDATE stores
    SET is_digital = TRUE
    WHERE LOWER(TRIM(name)) IN (
      'ea app / origin',
      'epic games store',
      'gog',
      'itch.io',
      'nintendo eshop',
      'playstation store (psn)',
      'prime gaming',
      'steam',
      'ubisoft connect',
      'xbox / ms store'
    );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS series (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  localized_names JSONB,
  company_id INTEGER REFERENCES companies(id),
  developer_id INTEGER REFERENCES developers(id),
  created_by_user_id INTEGER REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS games (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  localized_titles JSONB DEFAULT '{}'::jsonb,
  short_code TEXT,
  original_platform_id INTEGER REFERENCES platforms(id),
  genre_id INTEGER REFERENCES genres(id),
  release_date_jp TEXT,
  release_date_us TEXT,
  release_date_eu TEXT,
  company_id INTEGER REFERENCES companies(id),
  developer_id INTEGER REFERENCES developers(id),
  series_id INTEGER REFERENCES series(id),
  igdb_id INTEGER,
  cover_url TEXT,
  created_by_user_id INTEGER REFERENCES users(id),
  is_private BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS idx_games_title ON games(title);
CREATE INDEX IF NOT EXISTS idx_games_short_code ON games(short_code);

CREATE TABLE IF NOT EXISTS user_game_overrides (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  title TEXT,
  localized_titles JSONB,
  short_code TEXT,
  cover_url TEXT,
  original_platform_id INTEGER REFERENCES platforms(id),
  genre_id INTEGER REFERENCES genres(id),
  series_id INTEGER REFERENCES series(id),
  company_id INTEGER REFERENCES companies(id),
  developer_id INTEGER REFERENCES developers(id),
  release_date_jp TEXT,
  release_date_us TEXT,
  release_date_eu TEXT,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, game_id)
);

ALTER TABLE user_game_overrides ADD COLUMN IF NOT EXISTS company_id INTEGER REFERENCES companies(id);
ALTER TABLE user_game_overrides ADD COLUMN IF NOT EXISTS developer_id INTEGER REFERENCES developers(id);
ALTER TABLE user_game_overrides ADD COLUMN IF NOT EXISTS original_platform_id INTEGER REFERENCES platforms(id);

CREATE TABLE IF NOT EXISTS catalog_barcodes (
  id SERIAL PRIMARY KEY,
  barcode TEXT NOT NULL UNIQUE,
  item_type TEXT NOT NULL DEFAULT 'game',
  game_id INTEGER REFERENCES games(id) ON DELETE CASCADE,
  platform_id INTEGER REFERENCES platforms(id),
  market_id INTEGER REFERENCES markets(id),
  edition_title TEXT,
  created_by_user_id INTEGER REFERENCES users(id),
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_catalog_barcodes_code ON catalog_barcodes(barcode);

CREATE TABLE IF NOT EXISTS nfc_figure_types (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  company_id INTEGER REFERENCES companies(id)
);

CREATE TABLE IF NOT EXISTS nfc_figure_series (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  type_id INTEGER REFERENCES nfc_figure_types(id),
  company_id INTEGER REFERENCES companies(id)
);

CREATE TABLE IF NOT EXISTS game_entries (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_id INTEGER NOT NULL REFERENCES games(id),
  platform_id INTEGER REFERENCES platforms(id),
  purchase_date TEXT,
  price NUMERIC(10, 2),
  store_id INTEGER REFERENCES stores(id),
  market_id INTEGER REFERENCES markets(id),
  ownership_type TEXT NOT NULL DEFAULT 'physical',
  is_special_edition BOOLEAN NOT NULL DEFAULT FALSE,
  is_family_shared BOOLEAN NOT NULL DEFAULT FALSE,
  condition_id INTEGER REFERENCES conditions(id),
  barcode TEXT,
  notes TEXT
);

CREATE INDEX IF NOT EXISTS idx_game_entries_user_game ON game_entries(user_id, game_id);
CREATE INDEX IF NOT EXISTS idx_game_entries_user_platform ON game_entries(user_id, platform_id);
ALTER TABLE game_entries ADD COLUMN IF NOT EXISTS ownership_type TEXT NOT NULL DEFAULT 'physical';
ALTER TABLE game_entries ADD COLUMN IF NOT EXISTS image_url TEXT;

CREATE TABLE IF NOT EXISTS platform_entries (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform_id INTEGER REFERENCES platforms(id),
  purchase_date TEXT,
  price NUMERIC(10, 2),
  store_id INTEGER REFERENCES stores(id),
  condition_id INTEGER REFERENCES conditions(id),
  notes TEXT
);

CREATE TABLE IF NOT EXISTS controller_entries (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform_id INTEGER REFERENCES platforms(id),
  included_with_console BOOLEAN NOT NULL DEFAULT FALSE,
  description TEXT,
  purchase_date TEXT,
  price NUMERIC(10, 2),
  store_id INTEGER REFERENCES stores(id),
  condition_id INTEGER REFERENCES conditions(id)
);

CREATE TABLE IF NOT EXISTS accessory_entries (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform_id INTEGER REFERENCES platforms(id),
  included_with_console BOOLEAN NOT NULL DEFAULT FALSE,
  description TEXT,
  purchase_date TEXT,
  price NUMERIC(10, 2),
  store_id INTEGER REFERENCES stores(id),
  condition_id INTEGER REFERENCES conditions(id),
  details TEXT
);

CREATE TABLE IF NOT EXISTS emulation_console_entries (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  purchase_date TEXT,
  price NUMERIC(10, 2),
  store_id INTEGER REFERENCES stores(id)
);

CREATE TABLE IF NOT EXISTS nfc_figure_entries (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type_id INTEGER REFERENCES nfc_figure_types(id),
  name TEXT NOT NULL,
  series_id INTEGER REFERENCES nfc_figure_series(id),
  game_id INTEGER REFERENCES games(id),
  purchase_date TEXT,
  price NUMERIC(10, 2),
  store_id INTEGER REFERENCES stores(id),
  is_family_shared BOOLEAN NOT NULL DEFAULT FALSE,
  details TEXT,
  barcode TEXT
);

CREATE TABLE IF NOT EXISTS steelbook_entries (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_id INTEGER REFERENCES games(id),
  platform_id INTEGER REFERENCES platforms(id),
  purchase_date TEXT,
  price NUMERIC(10, 2),
  store_id INTEGER REFERENCES stores(id),
  included_with_game BOOLEAN NOT NULL DEFAULT FALSE,
  details TEXT
);

CREATE TABLE IF NOT EXISTS guide_entries (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_id INTEGER REFERENCES games(id),
  language_raw TEXT,
  language_code TEXT,
  purchase_date TEXT,
  price NUMERIC(10, 2),
  store_id INTEGER REFERENCES stores(id),
  details TEXT
);

CREATE TABLE IF NOT EXISTS artbook_entries (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  game_id INTEGER REFERENCES games(id),
  purchase_date TEXT,
  price NUMERIC(10, 2),
  store_id INTEGER REFERENCES stores(id),
  details TEXT
);

CREATE TABLE IF NOT EXISTS wanted_games (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  platform_id INTEGER REFERENCES platforms(id),
  max_price NUMERIC(10, 2),
  game_id INTEGER REFERENCES games(id) ON DELETE SET NULL,
  purchased_game_entry_id INTEGER REFERENCES game_entries(id) ON DELETE SET NULL,
  added_date TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

ALTER TABLE wanted_games ADD COLUMN IF NOT EXISTS added_date TEXT;
ALTER TABLE wanted_games ADD COLUMN IF NOT EXISTS purchased_game_entry_id INTEGER REFERENCES game_entries(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_wanted_games_user ON wanted_games(user_id);

CREATE TABLE IF NOT EXISTS wishlist_items (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category TEXT NOT NULL DEFAULT 'games',
  game_id INTEGER REFERENCES games(id),
  platform_id INTEGER REFERENCES platforms(id),
  market_id INTEGER REFERENCES markets(id),
  custom_title TEXT,
  target_price NUMERIC(10, 2),
  priority INTEGER NOT NULL DEFAULT 3,
  notes TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS game_playlogs (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  platform_id INTEGER REFERENCES platforms(id),
  status TEXT NOT NULL DEFAULT 'to_play',
  added_date TEXT,
  started_date TEXT,
  finished_date TEXT,
  hours_played NUMERIC(7, 1),
  score NUMERIC(4, 1),
  comments TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

ALTER TABLE game_playlogs ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;
ALTER TABLE game_playlogs ADD COLUMN IF NOT EXISTS added_date TEXT;

CREATE INDEX IF NOT EXISTS idx_game_playlogs_user_game ON game_playlogs(user_id, game_id);
CREATE INDEX IF NOT EXISTS idx_game_playlogs_user_status ON game_playlogs(user_id, status);

CREATE TABLE IF NOT EXISTS hall_of_fame (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_entry_id INTEGER NOT NULL REFERENCES game_entries(id) ON DELETE CASCADE,
  reason TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, game_entry_id)
);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'hall_of_fame' AND column_name = 'game_id'
  ) THEN
    ALTER TABLE hall_of_fame ADD COLUMN IF NOT EXISTS game_entry_id INTEGER REFERENCES game_entries(id) ON DELETE CASCADE;
    UPDATE hall_of_fame h
    SET game_entry_id = (
      SELECT ge.id FROM game_entries ge
      WHERE ge.user_id = h.user_id AND ge.game_id = h.game_id
      ORDER BY (ge.platform_id = h.platform_id) DESC, ge.id ASC
      LIMIT 1
    )
    WHERE h.game_entry_id IS NULL;
    DELETE FROM hall_of_fame WHERE game_entry_id IS NULL;
    ALTER TABLE hall_of_fame DROP CONSTRAINT IF EXISTS hall_of_fame_user_id_game_id_key;
    ALTER TABLE hall_of_fame DROP COLUMN IF EXISTS game_id;
    ALTER TABLE hall_of_fame DROP COLUMN IF EXISTS platform_id;
    ALTER TABLE hall_of_fame ALTER COLUMN game_entry_id SET NOT NULL;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_hall_of_fame_user_entry ON hall_of_fame(user_id, game_entry_id);
CREATE INDEX IF NOT EXISTS idx_hall_of_fame_user_order ON hall_of_fame(user_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_platform_entries_user ON platform_entries(user_id);
CREATE INDEX IF NOT EXISTS idx_controller_entries_user ON controller_entries(user_id);
CREATE INDEX IF NOT EXISTS idx_accessory_entries_user ON accessory_entries(user_id);
CREATE INDEX IF NOT EXISTS idx_emulation_console_entries_user ON emulation_console_entries(user_id);
CREATE INDEX IF NOT EXISTS idx_nfc_figure_entries_user ON nfc_figure_entries(user_id);
CREATE INDEX IF NOT EXISTS idx_steelbook_entries_user ON steelbook_entries(user_id);
CREATE INDEX IF NOT EXISTS idx_guide_entries_user ON guide_entries(user_id);
CREATE INDEX IF NOT EXISTS idx_artbook_entries_user ON artbook_entries(user_id);
CREATE INDEX IF NOT EXISTS idx_wishlist_items_user ON wishlist_items(user_id);

ALTER TABLE platform_entries ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE controller_entries ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE accessory_entries ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE emulation_console_entries ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE nfc_figure_entries ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE steelbook_entries ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE guide_entries ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE artbook_entries ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE wishlist_items ADD COLUMN IF NOT EXISTS image_url TEXT;

CREATE TABLE IF NOT EXISTS processed_mutations (
  client_mutation_id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  processed_at TIMESTAMP NOT NULL DEFAULT NOW()
);
`;

export async function getDb(customDataDir?: string): Promise<AppDatabase> {
  if (dbInstance) {
    return dbInstance;
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (databaseUrl && !databaseUrl.startsWith('pglite://')) {
    const queryClient = postgres(databaseUrl);
    dbInstance = drizzlePostgres(queryClient, { schema }) as unknown as AppDatabase;
    return dbInstance;
  }

  const targetDir = customDataDir ?? process.env.PGLITE_DATA_DIR ?? DEFAULT_PGLITE_DIR;
  if (targetDir !== 'memory://') {
    fs.mkdirSync(targetDir, { recursive: true });
  }
  pgliteClient = targetDir === 'memory://' ? new PGlite() : new PGlite(targetDir);
  await pgliteClient.waitReady;
  await pgliteClient.exec(INIT_SCHEMA_SQL);
  dbInstance = drizzlePglite(pgliteClient, { schema });
  return dbInstance;
}

export async function getPgliteClient(): Promise<PGlite | null> {
  await getDb();
  return pgliteClient;
}

export async function closeDb(): Promise<void> {
  if (pgliteClient) {
    await pgliteClient.close();
    pgliteClient = null;
    dbInstance = null;
  }
}
