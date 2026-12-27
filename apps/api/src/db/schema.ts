import {
  pgTable,
  serial,
  integer,
  text,
  boolean,
  numeric,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';
import type { LocalizedTitles } from '@videogames-db/shared';

// 1. Users (Multi-tenant authentication & preferences)
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  username: text('username').notNull().unique(),
  displayName: text('display_name').notNull(),
  passwordHash: text('password_hash').notNull(),
  preferredLocale: text('preferred_locale').notNull().default('es'),
  hidePricesByDefault: boolean('hide_prices_by_default').notNull().default(false),
  isPublicProfile: boolean('is_public_profile').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 2. Compañia -> companies
export const companies = pgTable('companies', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  websiteUrl: text('website_url'),
  createdByUserId: integer('created_by_user_id').references(() => users.id),
});

// 3. Desarroladora -> developers
export const developers = pgTable('developers', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  websiteUrl: text('website_url'),
  createdByUserId: integer('created_by_user_id').references(() => users.id),
});

// 4. Plataforma -> platforms (with split regional release dates: JP, US, EU)
export const platforms = pgTable('platforms', {
  id: serial('id').primaryKey(),
  abbreviation: text('abbreviation').notNull(),
  name: text('name').notNull(),
  companyId: integer('company_id').references(() => companies.id),
  releaseDateJp: text('release_date_jp'),
  releaseDateUs: text('release_date_us'),
  releaseDateEu: text('release_date_eu'),
  generation: integer('generation'),
});

// 5. Generos -> genres (Bilingual)
export const genres = pgTable('genres', {
  id: serial('id').primaryKey(),
  code: text('code').notNull(),
  nameEs: text('name_es').notNull(),
  nameEn: text('name_en').notNull(),
});

// 6. Estado -> conditions (Bilingual)
export const conditions = pgTable('conditions', {
  id: serial('id').primaryKey(),
  nameEs: text('name_es').notNull(),
  nameEn: text('name_en').notNull(),
  gradeOrder: integer('grade_order').notNull(),
});

// 7. Mercado -> markets (Bilingual)
export const markets = pgTable('markets', {
  id: serial('id').primaryKey(),
  code: text('code').notNull(),
  nameEs: text('name_es').notNull(),
  nameEn: text('name_en').notNull(),
  regionGroup: text('region_group').notNull().default('EU'),
});

// 8. Tienda -> stores
export const stores = pgTable('stores', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  websiteUrl: text('website_url'),
  isDigital: boolean('is_digital').notNull().default(false),
  createdByUserId: integer('created_by_user_id').references(() => users.id),
});

// 9. Serie -> series
export const series = pgTable('series', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  localizedNames: jsonb('localized_names').$type<LocalizedTitles>(),
  companyId: integer('company_id').references(() => companies.id),
  developerId: integer('developer_id').references(() => developers.id),
  createdByUserId: integer('created_by_user_id').references(() => users.id),
});

// 10. Videojuego -> games (Shared Global Catalog + Optional Private Entries + 3 Regional Release Dates)
export const games = pgTable(
  'games',
  {
    id: serial('id').primaryKey(),
    title: text('title').notNull(),
    localizedTitles: jsonb('localized_titles').$type<LocalizedTitles>().default({}),
    shortCode: text('short_code'),
    originalPlatformId: integer('original_platform_id').references(() => platforms.id),
    genreId: integer('genre_id').references(() => genres.id),
    releaseDateJp: text('release_date_jp'),
    releaseDateUs: text('release_date_us'),
    releaseDateEu: text('release_date_eu'),
    companyId: integer('company_id').references(() => companies.id),
    developerId: integer('developer_id').references(() => developers.id),
    seriesId: integer('series_id').references(() => series.id),
    igdbId: integer('igdb_id'),
    coverUrl: text('cover_url'),
    createdByUserId: integer('created_by_user_id').references(() => users.id),
    isPrivate: boolean('is_private').notNull().default(false),
  },
  (table) => [
    index('idx_games_title').on(table.title),
    index('idx_games_short_code').on(table.shortCode),
  ]
);

// 11. Hybrid Catalog Per-User Overrides
export const userGameOverrides = pgTable(
  'user_game_overrides',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    gameId: integer('game_id')
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    title: text('title'),
    localizedTitles: jsonb('localized_titles').$type<LocalizedTitles>(),
    shortCode: text('short_code'),
    coverUrl: text('cover_url'),
    originalPlatformId: integer('original_platform_id').references(() => platforms.id),
    genreId: integer('genre_id').references(() => genres.id),
    seriesId: integer('series_id').references(() => series.id),
    companyId: integer('company_id').references(() => companies.id),
    developerId: integer('developer_id').references(() => developers.id),
    releaseDateJp: text('release_date_jp'),
    releaseDateUs: text('release_date_us'),
    releaseDateEu: text('release_date_eu'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('uq_user_game_override').on(table.userId, table.gameId)]
);

// 12. Shared Barcode Registry (EAN / UPC -> Game + Platform + Market)
export const catalogBarcodes = pgTable(
  'catalog_barcodes',
  {
    id: serial('id').primaryKey(),
    barcode: text('barcode').notNull().unique(),
    itemType: text('item_type').notNull().default('game'),
    gameId: integer('game_id').references(() => games.id, { onDelete: 'cascade' }),
    platformId: integer('platform_id').references(() => platforms.id),
    marketId: integer('market_id').references(() => markets.id),
    editionTitle: text('edition_title'),
    createdByUserId: integer('created_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_catalog_barcodes_code').on(table.barcode)]
);

// 13. TiposFiguraNFC -> nfc_figure_types
export const nfcFigureTypes = pgTable('nfc_figure_types', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  companyId: integer('company_id').references(() => companies.id),
});

// 14. SerieFiguraNFC -> nfc_figure_series
export const nfcFigureSeries = pgTable('nfc_figure_series', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  typeId: integer('type_id').references(() => nfcFigureTypes.id),
  companyId: integer('company_id').references(() => companies.id),
});

// ============================================================================
// 9 OWNED COLLECTION ITEM CATEGORIES
// ============================================================================

// Category 1: EntradaVideojuego -> game_entries (4,027 records in Access)
export const gameEntries = pgTable(
  'game_entries',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    gameId: integer('game_id')
      .notNull()
      .references(() => games.id),
    platformId: integer('platform_id').references(() => platforms.id),
    purchaseDate: text('purchase_date'),
    price: numeric('price', { precision: 10, scale: 2 }),
    storeId: integer('store_id').references(() => stores.id),
    marketId: integer('market_id').references(() => markets.id),
    ownershipType: text('ownership_type').notNull().default('physical'),
    isSpecialEdition: boolean('is_special_edition').notNull().default(false),
    isFamilyShared: boolean('is_family_shared').notNull().default(false),
    conditionId: integer('condition_id').references(() => conditions.id),
    barcode: text('barcode'),
    notes: text('notes'),
    imageUrl: text('image_url'),
  },
  (table) => [
    index('idx_game_entries_user_game').on(table.userId, table.gameId),
    index('idx_game_entries_user_platform').on(table.userId, table.platformId),
  ]
);

// Category 2: EntradaPlataforma -> platform_entries (176 records in Access)
export const platformEntries = pgTable('platform_entries', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  platformId: integer('platform_id').references(() => platforms.id),
  purchaseDate: text('purchase_date'),
  price: numeric('price', { precision: 10, scale: 2 }),
  storeId: integer('store_id').references(() => stores.id),
  conditionId: integer('condition_id').references(() => conditions.id),
  notes: text('notes'),
  imageUrl: text('image_url'),
});

// Category 3: Mandos -> controller_entries (229 records in Access)
export const controllerEntries = pgTable('controller_entries', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  platformId: integer('platform_id').references(() => platforms.id),
  includedWithConsole: boolean('included_with_console').notNull().default(false),
  description: text('description'),
  purchaseDate: text('purchase_date'),
  price: numeric('price', { precision: 10, scale: 2 }),
  storeId: integer('store_id').references(() => stores.id),
  conditionId: integer('condition_id').references(() => conditions.id),
  imageUrl: text('image_url'),
});

// Category 4: Accesorios -> accessory_entries (84 records in Access)
export const accessoryEntries = pgTable('accessory_entries', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  platformId: integer('platform_id').references(() => platforms.id),
  includedWithConsole: boolean('included_with_console').notNull().default(false),
  description: text('description'),
  purchaseDate: text('purchase_date'),
  price: numeric('price', { precision: 10, scale: 2 }),
  storeId: integer('store_id').references(() => stores.id),
  conditionId: integer('condition_id').references(() => conditions.id),
  details: text('details'),
  imageUrl: text('image_url'),
});

// Category 5: ConsolaEmuladora -> emulation_console_entries (14 records in Access)
export const emulationConsoleEntries = pgTable('emulation_console_entries', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  purchaseDate: text('purchase_date'),
  price: numeric('price', { precision: 10, scale: 2 }),
  storeId: integer('store_id').references(() => stores.id),
  imageUrl: text('image_url'),
});

// Category 6: Figura NFC -> nfc_figure_entries (261 records in Access)
export const nfcFigureEntries = pgTable('nfc_figure_entries', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  typeId: integer('type_id').references(() => nfcFigureTypes.id),
  name: text('name').notNull(),
  seriesId: integer('series_id').references(() => nfcFigureSeries.id),
  gameId: integer('game_id').references(() => games.id),
  purchaseDate: text('purchase_date'),
  price: numeric('price', { precision: 10, scale: 2 }),
  storeId: integer('store_id').references(() => stores.id),
  isFamilyShared: boolean('is_family_shared').notNull().default(false),
  details: text('details'),
  barcode: text('barcode'),
  imageUrl: text('image_url'),
});

// Category 7: Steelbooks -> steelbook_entries (86 records in Access)
export const steelbookEntries = pgTable('steelbook_entries', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  gameId: integer('game_id').references(() => games.id),
  platformId: integer('platform_id').references(() => platforms.id),
  purchaseDate: text('purchase_date'),
  price: numeric('price', { precision: 10, scale: 2 }),
  storeId: integer('store_id').references(() => stores.id),
  includedWithGame: boolean('included_with_game').notNull().default(false),
  details: text('details'),
  imageUrl: text('image_url'),
});

// Category 8: Guia -> guide_entries (99 records in Access)
export const guideEntries = pgTable('guide_entries', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  gameId: integer('game_id').references(() => games.id),
  languageRaw: text('language_raw'),
  languageCode: text('language_code'),
  purchaseDate: text('purchase_date'),
  price: numeric('price', { precision: 10, scale: 2 }),
  storeId: integer('store_id').references(() => stores.id),
  details: text('details'),
  imageUrl: text('image_url'),
});

// Category 9: Libro de Arte -> artbook_entries (83 records in Access)
export const artbookEntries = pgTable('artbook_entries', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  gameId: integer('game_id').references(() => games.id),
  purchaseDate: text('purchase_date'),
  price: numeric('price', { precision: 10, scale: 2 }),
  storeId: integer('store_id').references(() => stores.id),
  details: text('details'),
  imageUrl: text('image_url'),
});

// Digital Stash (Lightweight table for low-priority / freebie digital games kept outside the main catalog)
export const stashGames = pgTable(
  'stash_games',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    storeId: integer('store_id').references(() => stores.id, { onDelete: 'set null' }),
    platformId: integer('platform_id').references(() => platforms.id, { onDelete: 'set null' }),
    externalAppId: integer('external_app_id'),
    notes: text('notes'),
    addedDate: text('added_date'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_stash_games_user').on(table.userId)]
);

// Wanted Games (Standalone or catalog-linked wanted list with max price)
export const wantedGames = pgTable(
  'wanted_games',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    platformId: integer('platform_id').references(() => platforms.id),
    maxPrice: numeric('max_price', { precision: 10, scale: 2 }),
    gameId: integer('game_id').references(() => games.id, { onDelete: 'set null' }),
    purchasedGameEntryId: integer('purchased_game_entry_id').references(() => gameEntries.id, {
      onDelete: 'set null',
    }),
    addedDate: text('added_date'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_wanted_games_user').on(table.userId)]
);

// Backlog & Playthrough Tracker (Multiple playthroughs per game supported)
export const gamePlaylogs = pgTable(
  'game_playlogs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    gameId: integer('game_id')
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    platformId: integer('platform_id').references(() => platforms.id),
    status: text('status').notNull().default('to_play'),
    addedDate: text('added_date'),
    startedDate: text('started_date'),
    finishedDate: text('finished_date'),
    hoursPlayed: numeric('hours_played', { precision: 7, scale: 1 }),
    score: numeric('score', { precision: 4, scale: 1 }),
    comments: text('comments'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_game_playlogs_user_game').on(table.userId, table.gameId),
    index('idx_game_playlogs_user_status').on(table.userId, table.status),
  ]
);

// Hall of Fame (curated top collection games showcase)
export const hallOfFame = pgTable(
  'hall_of_fame',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    gameEntryId: integer('game_entry_id')
      .notNull()
      .references(() => gameEntries.id, { onDelete: 'cascade' }),
    reason: text('reason'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_hall_of_fame_user_entry').on(table.userId, table.gameEntryId),
    index('idx_hall_of_fame_user_order').on(table.userId, table.sortOrder),
  ]
);

// Processed Offline Mutations Log (Idempotency guard for /api/v1/sync/push)
export const processedMutations = pgTable('processed_mutations', {
  clientMutationId: text('client_mutation_id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  action: text('action').notNull(),
  processedAt: timestamp('processed_at').defaultNow().notNull(),
});
