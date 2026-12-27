import { z } from 'zod';

export const SupportedLocaleSchema = z.enum(['es', 'en']);
export type SupportedLocale = z.infer<typeof SupportedLocaleSchema>;

export const CollectionCategorySchema = z.enum([
  'games',
  'platforms',
  'controllers',
  'accessories',
  'emulation-consoles',
  'nfc-figures',
  'steelbooks',
  'guides',
  'artbooks',
]);
export type CollectionCategory = z.infer<typeof CollectionCategorySchema>;

export const COLLECTION_CATEGORIES: CollectionCategory[] = [
  'games',
  'platforms',
  'controllers',
  'accessories',
  'emulation-consoles',
  'nfc-figures',
  'steelbooks',
  'guides',
  'artbooks',
];

export const LocalizedTitlesSchema = z.object({
  es: z.string().optional(),
  en: z.string().optional(),
  ja: z.string().optional(),
  aliases: z.array(z.string()).optional(),
});
export type LocalizedTitles = z.infer<typeof LocalizedTitlesSchema>;

export const RegionalReleaseDatesSchema = z.object({
  releaseDateJp: z.string().nullable().optional(),
  releaseDateUs: z.string().nullable().optional(),
  releaseDateEu: z.string().nullable().optional(),
});
export type RegionalReleaseDates = z.infer<typeof RegionalReleaseDatesSchema>;

export const CreateCatalogGameSchema = z.object({
  title: z.string().min(1),
  localizedTitles: LocalizedTitlesSchema.optional(),
  shortCode: z.string().max(31).nullable().optional(),
  originalPlatformId: z.number().int().nullable().optional(),
  genreId: z.number().int().nullable().optional(),
  releaseDateJp: z.string().nullable().optional(),
  releaseDateUs: z.string().nullable().optional(),
  releaseDateEu: z.string().nullable().optional(),
  companyId: z.number().int().nullable().optional(),
  developerId: z.number().int().nullable().optional(),
  seriesId: z.number().int().nullable().optional(),
  igdbId: z.number().int().nullable().optional(),
  coverUrl: z.string().nullable().optional(),
  isPrivate: z.boolean().optional().default(false),
});
export type CreateCatalogGameInput = z.infer<typeof CreateCatalogGameSchema>;

export const UserGameOverrideSchema = z.object({
  title: z.string().min(1).nullable().optional(),
  localizedTitles: LocalizedTitlesSchema.nullable().optional(),
  shortCode: z.string().max(31).nullable().optional(),
  coverUrl: z.string().nullable().optional(),
  originalPlatformId: z.number().int().nullable().optional(),
  genreId: z.number().int().nullable().optional(),
  seriesId: z.number().int().nullable().optional(),
  companyId: z.number().int().nullable().optional(),
  developerId: z.number().int().nullable().optional(),
  releaseDateJp: z.string().nullable().optional(),
  releaseDateUs: z.string().nullable().optional(),
  releaseDateEu: z.string().nullable().optional(),
});
export type UserGameOverrideInput = z.infer<typeof UserGameOverrideSchema>;

export const OwnershipTypeSchema = z.enum(['physical', 'digital', 'subscription']);
export type OwnershipType = z.infer<typeof OwnershipTypeSchema>;

export const OWNERSHIP_TYPES: OwnershipType[] = ['physical', 'digital', 'subscription'];

export const CreateGameEntrySchema = z.object({
  gameId: z.number().int(),
  platformId: z.number().int().nullable().optional(),
  purchaseDate: z.string().nullable().optional(),
  price: z.number().nonnegative().nullable().optional(),
  storeId: z.number().int().nullable().optional(),
  marketId: z.number().int().nullable().optional(),
  conditionId: z.number().int().nullable().optional(),
  ownershipType: OwnershipTypeSchema.optional().default('physical'),
  isSpecialEdition: z.boolean().optional().default(false),
  isFamilyShared: z.boolean().optional().default(false),
  barcode: z.string().max(64).nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
  imageUrl: z.string().nullable().optional(),
});
export type CreateGameEntryInput = z.infer<typeof CreateGameEntrySchema>;

export const PlaylogStatusSchema = z.enum([
  'to_play',
  'playing',
  'completed',
  'mastered',
  'on_hold',
  'dropped',
]);
export type PlaylogStatus = z.infer<typeof PlaylogStatusSchema>;

export const PLAYLOG_STATUSES: PlaylogStatus[] = [
  'to_play',
  'playing',
  'completed',
  'mastered',
  'on_hold',
  'dropped',
];

export const CreateGamePlaylogSchema = z.object({
  gameId: z.number().int(),
  platformId: z.number().int().nullable().optional(),
  status: PlaylogStatusSchema.default('to_play'),
  addedDate: z.string().nullable().optional(),
  startedDate: z.string().nullable().optional(),
  finishedDate: z.string().nullable().optional(),
  hoursPlayed: z.number().nonnegative().nullable().optional(),
  score: z.number().min(0).max(10).nullable().optional(),
  comments: z.string().max(4000).nullable().optional(),
});
export type CreateGamePlaylogInput = z.infer<typeof CreateGamePlaylogSchema>;

export const CreateWantedGameSchema = z.object({
  name: z.string().min(1).max(300),
  platformId: z.number().int().nullable().optional(),
  maxPrice: z.number().nonnegative().nullable().optional(),
  gameId: z.number().int().nullable().optional(),
  purchasedGameEntryId: z.number().int().nullable().optional(),
  addedDate: z.string().nullable().optional(),
});
export type CreateWantedGameInput = z.infer<typeof CreateWantedGameSchema>;

export const UpdateWantedGameSchema = CreateWantedGameSchema.partial();
export type UpdateWantedGameInput = z.infer<typeof UpdateWantedGameSchema>;

export const CreateStashGameSchema = z.object({
  title: z.string().trim().min(1).max(300),
  storeId: z.number().int().nullable().optional(),
  platformId: z.number().int().nullable().optional(),
  externalAppId: z.number().int().positive().nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  addedDate: z.string().nullable().optional(),
});
export type CreateStashGameInput = z.infer<typeof CreateStashGameSchema>;

export const UpdateStashGameSchema = CreateStashGameSchema.partial();
export type UpdateStashGameInput = z.infer<typeof UpdateStashGameSchema>;

export const BulkCreateStashGamesSchema = z.object({
  items: z.array(CreateStashGameSchema).min(1).max(500),
});
export type BulkCreateStashGamesInput = z.infer<typeof BulkCreateStashGamesSchema>;

export const CreateHallOfFameSchema = z.object({
  gameEntryId: z.number().int(),
  reason: z.string().max(1000).nullable().optional(),
});
export type CreateHallOfFameInput = z.infer<typeof CreateHallOfFameSchema>;

export const OfflineMutationSchema = z.object({
  clientMutationId: z.string().min(1),
  action: z.enum([
    'CREATE_CATALOG_GAME',
    'CREATE_GAME_ENTRY',
    'UPDATE_GAME_ENTRY',
    'UPDATE_GAME_OVERRIDE',
    'LINK_BARCODE',
    'DELETE_BARCODE',
    'UPSERT_PLAYLOG',
    'DELETE_PLAYLOG',
    'REORDER_PLAYLOGS',
    'UPSERT_WANTED_GAME',
    'DELETE_WANTED_GAME',
    'UPSERT_STASH_GAME',
    'DELETE_STASH_GAME',
    'UPSERT_COLLECTION_ITEM',
    'DELETE_COLLECTION_ITEM',
    'UPSERT_CATALOG_ENTITY',
    'DELETE_CATALOG_GAME',
    'DELETE_CATALOG_ENTITY',
    'UPSERT_HALL_OF_FAME',
    'DELETE_HALL_OF_FAME',
    'REORDER_HALL_OF_FAME',
  ]),
  payload: z.record(z.unknown()),
  createdAt: z.string(),
});
export type OfflineMutation = z.infer<typeof OfflineMutationSchema>;

export const SyncPushBatchSchema = z.object({
  mutations: z.array(OfflineMutationSchema),
});
export type SyncPushBatch = z.infer<typeof SyncPushBatchSchema>;

/**
 * Bilingual translations for the 7 legacy Estado (Condition) records
 */
export const CONDITION_TRANSLATIONS: Record<number, { es: string; en: string }> = {
  1: { es: 'Nuevo (precintado)', en: 'Brand New (Sealed)' },
  2: { es: 'Como nuevo', en: 'Like New (Mint)' },
  3: { es: 'Muy bien', en: 'Very Good' },
  4: { es: 'Bien', en: 'Good' },
  5: { es: 'Regular', en: 'Fair' },
  6: { es: 'Mal', en: 'Poor' },
  7: { es: 'Muy mal', en: 'Very Poor' },
};

/**
 * Bilingual translations for the 9 legacy Mercado (Market / Region) records
 */
export const MARKET_TRANSLATIONS: Record<string, { es: string; en: string; regionGroup: string }> = {
  'PAL-ESP': { es: 'PAL España', en: 'PAL Spain', regionGroup: 'EU' },
  'PAL-UK': { es: 'PAL Reino Unido', en: 'PAL United Kingdom', regionGroup: 'EU' },
  'USA': { es: 'NTSC-U (EE. UU.)', en: 'NTSC-U (USA)', regionGroup: 'US' },
  'JP': { es: 'NTSC-J (Japón)', en: 'NTSC-J (Japan)', regionGroup: 'JP' },
  'PAL-FR': { es: 'PAL Francia', en: 'PAL France', regionGroup: 'EU' },
  'PAL-otro': { es: 'PAL (Otro)', en: 'PAL (Other)', regionGroup: 'EU' },
  'Asia': { es: 'Asia', en: 'Asia', regionGroup: 'ASIA' },
  'PAL-IT': { es: 'PAL Italia', en: 'PAL Italy', regionGroup: 'EU' },
  'PAL-DE': { es: 'PAL Alemania', en: 'PAL Germany', regionGroup: 'EU' },
};

/**
 * Bilingual English equivalents for common Spanish genre names in Videojuegos.accdb
 */
export const GENRE_EN_TRANSLATIONS: Record<string, string> = {
  'Plataformas': 'Platformer',
  'Shooter en Primera Persona': 'First-Person Shooter',
  'Shooter en Tercera Persona': 'Third-Person Shooter',
  'Estrategia en tiempo real': 'Real-Time Strategy',
  'Aventuras': 'Adventure',
  'Acción': 'Action',
  'Conducción simulación': 'Racing Simulation',
  'Arcade': 'Arcade',
  'Rol': 'Role-Playing (RPG)',
  'Rol Japonés': 'Japanese RPG (JRPG)',
  'Musical': 'Music',
  'Aventura gráfica': 'Point & Click Adventure',
  'Infiltración': 'Stealth',
  'Construcción y Simulación': 'Construction & Management Sim',
  'Rol y Hack and Slash': 'Action Hack & Slash RPG',
  'Scroll lateral': 'Side-Scroller',
  'Plataformas con puzzles': 'Puzzle Platformer',
  'Shooter sobre railes': 'Rail Shooter',
  'Lucha': 'Fighting',
  'Deportes': 'Sports',
  'Conducción arcade': 'Arcade Racing',
  'Estrategia por turnos': 'Turn-Based Strategy',
  'Puzzles': 'Puzzle',
  'Simulación': 'Simulation',
  'Minijuegos': 'Minigames / Party',
};

export interface ResolveCoversBatchResponse {
  processed: number;
  resolvedCount: number;
  resolved: Array<{ gameId: number; coverUrl: string; source: string }>;
}

export interface SyncPushFailure {
  clientMutationId: string;
  action: string;
  error: string;
}

export interface SyncPushResponse {
  processedCount: number;
  appliedIds: string[];
  failedCount: number;
  failed: SyncPushFailure[];
}

export const CatalogEntitySchemas = {
  platforms: z.object({
    abbreviation: z.string().trim().min(1),
    name: z.string().trim().min(1),
    companyId: z.coerce.number().int().nullable().optional(),
    releaseDateJp: z.string().trim().nullable().optional(),
    releaseDateUs: z.string().trim().nullable().optional(),
    releaseDateEu: z.string().trim().nullable().optional(),
    generation: z.coerce.number().int().nullable().optional(),
  }),
  stores: z.object({
    name: z.string().trim().min(1),
    websiteUrl: z.string().trim().nullable().optional(),
    isDigital: z.boolean().optional(),
  }),
  nfcTypes: z.object({
    name: z.string().trim().min(1),
    companyId: z.coerce.number().int().nullable().optional(),
  }),
  nfcSeries: z.object({
    name: z.string().trim().min(1),
    typeId: z.coerce.number().int().nullable().optional(),
    companyId: z.coerce.number().int().nullable().optional(),
  }),
  series: z.object({
    name: z.string().trim().min(1),
    localizedNames: LocalizedTitlesSchema.nullable().optional(),
    companyId: z.coerce.number().int().nullable().optional(),
    developerId: z.coerce.number().int().nullable().optional(),
  }),
  companies: z.object({
    name: z.string().trim().min(1),
    websiteUrl: z.string().trim().nullable().optional(),
  }),
  developers: z.object({
    name: z.string().trim().min(1),
    websiteUrl: z.string().trim().nullable().optional(),
  }),
  genres: z.object({
    code: z.string().trim().min(1),
    nameEs: z.string().trim().min(1),
    nameEn: z.string().trim().min(1),
  }),
} as const;

export type CatalogEntityType = keyof typeof CatalogEntitySchemas;
