import { APP_VERSION } from '@videogames-db/shared';
import type { LookupMaps } from '../context/AppDataContext.js';
import type {
  CachedCatalogGame,
  CachedGameEntry,
  CachedLookupBundle,
} from '../db/offline-db.js';

function escapeCsvCell(val: unknown, delimiter = ','): string {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (str.includes(delimiter) || /["\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsv(headers: string[], rows: unknown[][], delimiter = ','): string {
  const lines = [
    headers.map((h) => escapeCsvCell(h, delimiter)).join(delimiter),
    ...rows.map((row) => row.map((c) => escapeCsvCell(c, delimiter)).join(delimiter)),
  ];
  return `\uFEFF${lines.join('\r\n')}`;
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function buildCollectionBackupPayload(params: {
  gameEntries: CachedGameEntry[];
  catalogGames: CachedCatalogGame[];
  lookups: CachedLookupBundle | null;
}) {
  const { gameEntries, catalogGames, lookups } = params;
  return {
    type: 'gamevault-collection',
    version: 1,
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    collection: {
      games: gameEntries,
      ...(lookups?.otherCategories ?? {}),
    },
    backlog: lookups?.playlogs ?? [],
    hallOfFame: lookups?.hallOfFame ?? [],
    wanted: lookups?.wantedGames ?? [],
    catalogGamesCount: catalogGames.length,
  };
}

export function exportFullJsonBackup(params: {
  gameEntries: CachedGameEntry[];
  catalogGames: CachedCatalogGame[];
  lookups: CachedLookupBundle | null;
}): void {
  const payload = buildCollectionBackupPayload(params);
  const dateStamp = new Date().toISOString().slice(0, 10);
  downloadTextFile(
    `videogames-collection-${dateStamp}.json`,
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8'
  );
}

export function buildDatabaseBackupPayload(params: {
  catalogGames: CachedCatalogGame[];
  lookups: CachedLookupBundle | null;
}) {
  const { catalogGames, lookups } = params;
  return {
    type: 'gamevault-database',
    version: 1,
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    games: catalogGames,
    platforms: lookups?.platforms ?? [],
    genres: lookups?.genres ?? [],
    conditions: lookups?.conditions ?? [],
    markets: lookups?.markets ?? [],
    stores: lookups?.stores ?? [],
    series: lookups?.series ?? [],
    companies: lookups?.companies ?? [],
    developers: lookups?.developers ?? [],
    nfcFigureTypes: lookups?.nfcFigureTypes ?? [],
    nfcFigureSeries: lookups?.nfcFigureSeries ?? [],
    barcodes: lookups?.barcodes ?? [],
  };
}

export function exportDatabaseJsonBackup(params: {
  catalogGames: CachedCatalogGame[];
  lookups: CachedLookupBundle | null;
}): void {
  const payload = buildDatabaseBackupPayload(params);
  const dateStamp = new Date().toISOString().slice(0, 10);
  downloadTextFile(
    `videogames-database-${dateStamp}.json`,
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8'
  );
}

export function buildAllDataBackupPayload(params: {
  gameEntries: CachedGameEntry[];
  catalogGames: CachedCatalogGame[];
  lookups: CachedLookupBundle | null;
}) {
  return {
    type: 'gamevault-full-backup',
    version: 1,
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    database: buildDatabaseBackupPayload({
      catalogGames: params.catalogGames,
      lookups: params.lookups,
    }),
    collectionData: buildCollectionBackupPayload(params),
  };
}

export function exportAllDataJsonBackup(params: {
  gameEntries: CachedGameEntry[];
  catalogGames: CachedCatalogGame[];
  lookups: CachedLookupBundle | null;
}): void {
  const payload = buildAllDataBackupPayload(params);
  const dateStamp = new Date().toISOString().slice(0, 10);
  downloadTextFile(
    `videogames-all-data-${dateStamp}.json`,
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8'
  );
}

export function exportFullCsvBackup(params: {
  gameEntries: CachedGameEntry[];
  lookups: CachedLookupBundle | null;
  lookupMaps: LookupMaps;
  locale: 'es' | 'en';
}): void {
  const { gameEntries, lookups, lookupMaps, locale } = params;
  const headers = [
    'section',
    'id',
    'title',
    'platform',
    'market',
    'condition',
    'store',
    'date',
    'price',
    'status',
    'extra',
    'notes',
  ];
  const rows: unknown[][] = [];

  for (const e of gameEntries) {
    const game = lookupMaps.gameMap.get(e.gameId);
    const plat = e.platformId ? lookupMaps.platMap.get(e.platformId) : undefined;
    const mkt = e.marketId ? lookupMaps.mktMap.get(e.marketId) : undefined;
    const cond = e.conditionId ? lookupMaps.condMap.get(e.conditionId) : undefined;
    const store = e.storeId ? lookupMaps.stMap.get(e.storeId) : undefined;
    rows.push([
      'collection:games',
      e.id,
      game?.localizedTitles?.[locale] ?? game?.title ?? '',
      plat?.abbreviation ?? '',
      mkt?.code ?? '',
      cond ? (locale === 'en' ? cond.nameEn : cond.nameEs) : '',
      store?.name ?? '',
      e.purchaseDate ?? '',
      e.price ?? '',
      e.ownershipType ?? 'physical',
      [e.isSpecialEdition ? 'Collector' : '', e.isFamilyShared ? 'Family' : '']
        .filter(Boolean)
        .join('; '),
      e.notes ?? '',
    ]);
  }

  for (const [cat, items] of Object.entries(lookups?.otherCategories ?? {})) {
    for (const item of items ?? []) {
      const game = item.gameId ? lookupMaps.gameMap.get(Number(item.gameId)) : undefined;
      const plat = item.platformId ? lookupMaps.platMap.get(Number(item.platformId)) : undefined;
      const mkt = item.marketId ? lookupMaps.mktMap.get(Number(item.marketId)) : undefined;
      const cond = item.conditionId ? lookupMaps.condMap.get(Number(item.conditionId)) : undefined;
      const store = item.storeId ? lookupMaps.stMap.get(Number(item.storeId)) : undefined;
      const title =
        item.title ??
        item.name ??
        item.customTitle ??
        item.description ??
        game?.localizedTitles?.[locale] ??
        game?.title ??
        plat?.name ??
        '';
      rows.push([
        `collection:${cat}`,
        item.id ?? '',
        title,
        plat?.abbreviation ?? '',
        mkt?.code ?? '',
        cond ? (locale === 'en' ? cond.nameEn : cond.nameEs) : '',
        store?.name ?? '',
        item.purchaseDate ?? '',
        item.price ?? item.targetPrice ?? '',
        '',
        '',
        item.notes ?? item.details ?? '',
      ]);
    }
  }

  for (const p of lookups?.playlogs ?? []) {
    const game = lookupMaps.gameMap.get(p.gameId);
    const plat = p.platformId ? lookupMaps.platMap.get(p.platformId) : undefined;
    rows.push([
      'backlog',
      p.id,
      game?.localizedTitles?.[locale] ?? game?.title ?? '',
      plat?.abbreviation ?? '',
      '',
      '',
      '',
      p.finishedDate ?? p.startedDate ?? p.addedDate ?? '',
      '',
      p.status,
      p.hoursPlayed !== null && p.hoursPlayed !== undefined ? `${p.hoursPlayed}h` : '',
      p.comments ?? '',
    ]);
  }

  for (const w of lookups?.wantedGames ?? []) {
    const plat = w.platformId ? lookupMaps.platMap.get(w.platformId) : undefined;
    rows.push([
      'wanted',
      w.id,
      w.name,
      plat?.abbreviation ?? '',
      '',
      '',
      '',
      w.addedDate ?? '',
      w.maxPrice ?? '',
      '',
      '',
      '',
    ]);
  }

  const dateStamp = new Date().toISOString().slice(0, 10);
  downloadTextFile(
    `videogames-backup-${dateStamp}.csv`,
    toCsv(headers, rows),
    'text/csv;charset=utf-8'
  );
}

export function exportGamesCustomCsv(params: {
  gameEntries: CachedGameEntry[];
  lookupMaps: LookupMaps;
  locale: 'es' | 'en';
}): void {
  const { gameEntries, lookupMaps, locale } = params;
  const headers = [
    'id',
    'full name',
    'platform abbreviation',
    'purchase date',
    'price',
    'store',
    'market/region abbreviation',
    "collector's edition",
    'family',
    'state',
    'Description',
  ];

  const rows = gameEntries
    .filter((e) => (e.ownershipType ?? 'physical') === 'physical')
    .map((e) => {
    const game = lookupMaps.gameMap.get(e.gameId);
    const plat = e.platformId ? lookupMaps.platMap.get(e.platformId) : undefined;
    const store = e.storeId ? lookupMaps.stMap.get(e.storeId) : undefined;
    const mkt = e.marketId ? lookupMaps.mktMap.get(e.marketId) : undefined;
    const cond = e.conditionId ? lookupMaps.condMap.get(e.conditionId) : undefined;
    return [
      e.id,
      game?.localizedTitles?.[locale] ?? game?.title ?? '',
      plat?.abbreviation ?? '',
      e.purchaseDate ?? '',
      e.price !== null && e.price !== undefined ? String(e.price).replace('.', ',') : '',
      store?.name ?? '',
      mkt?.code ?? '',
      e.isSpecialEdition ? 'VERDADERO' : 'FALSO',
      e.isFamilyShared ? 'VERDADERO' : 'FALSO',
      cond?.nameEs ?? '',
      e.notes ?? '',
    ];
  });

  const dateStamp = new Date().toISOString().slice(0, 10);
  downloadTextFile(
    `videogames-collection-${dateStamp}.csv`,
    toCsv(headers, rows, '\t'),
    'text/csv;charset=utf-8'
  );
}
