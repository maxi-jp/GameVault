import Dexie, { type Table } from 'dexie';
import type {
  LocalizedTitles,
  OfflineMutation,
  PlaylogStatus,
  OwnershipType,
  SyncPushResponse,
} from '@videogames-db/shared';

export interface CachedCatalogGame {
  id: number;
  title: string;
  canonicalTitle: string;
  localizedTitles: LocalizedTitles;
  shortCode: string | null;
  originalPlatformId: number | null;
  genreId: number | null;
  releaseDateJp: string | null;
  releaseDateUs: string | null;
  releaseDateEu: string | null;
  companyId: number | null;
  developerId: number | null;
  seriesId: number | null;
  igdbId: number | null;
  coverUrl: string | null;
  hasUserOverride?: boolean;
}

export interface CachedGameEntry {
  id: number;
  gameId: number;
  platformId: number | null;
  purchaseDate: string | null;
  price: number | null;
  storeId: number | null;
  marketId: number | null;
  ownershipType?: OwnershipType;
  isSpecialEdition: boolean;
  isFamilyShared: boolean;
  conditionId: number | null;
  barcode: string | null;
  notes: string | null;
  imageUrl?: string | null;
}

export interface CachedPlatform {
  id: number;
  abbreviation: string;
  name: string;
  companyId: number | null;
  releaseDateJp: string | null;
  releaseDateUs: string | null;
  releaseDateEu: string | null;
  generation: number | null;
}

export interface CachedGamePlaylog {
  id: number;
  gameId: number;
  platformId: number | null;
  status: PlaylogStatus;
  addedDate?: string | null;
  startedDate: string | null;
  finishedDate: string | null;
  hoursPlayed: number | null;
  score: number | null;
  comments: string | null;
  sortOrder?: number;
}

export interface CachedWantedGame {
  id: number;
  name: string;
  platformId: number | null;
  maxPrice: number | null;
  gameId: number | null;
  purchasedGameEntryId?: number | null;
  addedDate?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface CachedStashGame {
  id: number;
  title: string;
  storeId: number | null;
  platformId: number | null;
  externalAppId?: number | null;
  notes?: string | null;
  addedDate?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface CachedHallOfFameItem {
  id: number;
  gameEntryId: number;
  reason: string | null;
  sortOrder: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface CachedLookupBundle {
  id: string;
  syncedAt: string;
  platforms: CachedPlatform[];
  genres: Array<{ id: number; code: string; nameEs: string; nameEn: string }>;
  conditions: Array<{ id: number; nameEs: string; nameEn: string; gradeOrder: number }>;
  markets: Array<{ id: number; code: string; nameEs: string; nameEn: string; regionGroup: string }>;
  stores: Array<{ id: number; name: string; websiteUrl: string | null; isDigital?: boolean }>;
  series: Array<{ id: number; name: string; companyId?: number | null; developerId?: number | null }>;
  companies: Array<{ id: number; name: string; websiteUrl?: string | null }>;
  developers: Array<{ id: number; name: string; websiteUrl?: string | null }>;
  nfcFigureTypes: Array<{ id: number; name: string; companyId?: number | null }>;
  nfcFigureSeries: Array<{ id: number; name: string; typeId: number | null; companyId?: number | null }>;
  barcodes: Array<{ barcode: string; gameId: number | null; platformId: number | null; marketId: number | null }>;
  ancillaryCountsByGame: Record<
    number,
    { steelbooks: number; guides: number; artbooks: number; nfcFigures: number }
  >;
  playlogs?: CachedGamePlaylog[];
  wantedGames?: CachedWantedGame[];
  stashGames?: CachedStashGame[];
  hallOfFame?: CachedHallOfFameItem[];
  // Cached raw items for all non-game categories so tab & category switching is 100% instant (0 network requests)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  otherCategories?: Record<string, any[]>;
}

export class GameVaultOfflineDB extends Dexie {
  catalogGames!: Table<CachedCatalogGame, number>;
  gameEntries!: Table<CachedGameEntry, number>;
  lookupBundles!: Table<CachedLookupBundle, string>;
  mutationQueue!: Table<OfflineMutation & { lastError?: string }, string>;

  constructor() {
    super('GameVaultOfflineDB');
    this.version(1).stores({
      catalogGames: 'id, title, shortCode, originalPlatformId, genreId, seriesId',
      gameEntries: 'id, gameId, platformId, marketId, conditionId, barcode',
      lookupBundles: 'id',
      mutationQueue: 'clientMutationId, action, createdAt',
    });
  }
}

export const offlineDb = new GameVaultOfflineDB();

export function nextTempId(): number {
  return -(Math.floor(Math.random() * 1_000_000) + 1);
}

export function hasNegativeRefs(
  recordId?: number | null,
  payload?: Record<string, unknown>
): boolean {
  if (typeof recordId === 'number' && recordId < 0) return true;
  if (!payload) return false;
  return Object.values(payload).some((v) => typeof v === 'number' && v < 0);
}

export class SyncHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'SyncHttpError';
    this.status = status;
  }
}

export async function syncSnapshotFromServer(
  locale: 'es' | 'en' = 'es',
  opts?: { force?: boolean }
): Promise<{
  syncedAt: string;
  gamesCount: number;
  entriesCount: number;
  unchanged?: boolean;
}> {
  // First push any queued offline mutations
  const pushedCount = await flushOfflineMutationQueue();

  const etagKey = `gamevault_snapshot_etag_${locale}`;
  const forceFullPull = Boolean(opts?.force) || pushedCount > 0;
  if (forceFullPull && typeof localStorage !== 'undefined') {
    localStorage.removeItem(etagKey);
  }
  const prevEtag =
    !forceFullPull && typeof localStorage !== 'undefined' ? localStorage.getItem(etagKey) : null;

  const res = await fetch(`/api/v1/sync/snapshot?locale=${locale}`, {
    cache: 'no-store',
    headers: prevEtag ? { 'If-None-Match': prevEtag } : undefined,
    signal: AbortSignal.timeout(20000),
  });
  if (res.status === 304) {
    return {
      syncedAt: new Date().toISOString(),
      gamesCount: 0,
      entriesCount: 0,
      unchanged: true,
    };
  }
  if (!res.ok) {
    throw new SyncHttpError(res.status, `Snapshot sync failed with status ${res.status}`);
  }
  const newEtag = res.headers.get('etag');
  const data = await res.json();

  const ancillaryCountsByGame: CachedLookupBundle['ancillaryCountsByGame'] = {};
  const ensureGameAnc = (gid: number) => {
    if (!ancillaryCountsByGame[gid]) {
      ancillaryCountsByGame[gid] = { steelbooks: 0, guides: 0, artbooks: 0, nfcFigures: 0 };
    }
    return ancillaryCountsByGame[gid];
  };

  for (const s of data.collection.steelbooks ?? []) {
    if (s.gameId) ensureGameAnc(s.gameId).steelbooks += 1;
  }
  for (const g of data.collection.guides ?? []) {
    if (g.gameId) ensureGameAnc(g.gameId).guides += 1;
  }
  for (const a of data.collection.artbooks ?? []) {
    if (a.gameId) ensureGameAnc(a.gameId).artbooks += 1;
  }
  for (const n of data.collection.nfcFigures ?? []) {
    if (n.gameId) ensureGameAnc(n.gameId).nfcFigures += 1;
  }

  await offlineDb.transaction(
    'rw',
    offlineDb.catalogGames,
    offlineDb.gameEntries,
    offlineDb.lookupBundles,
    async () => {
      await offlineDb.catalogGames.clear();
      await offlineDb.catalogGames.bulkPut(data.catalogGames ?? []);

      await offlineDb.gameEntries.clear();
      await offlineDb.gameEntries.bulkPut(data.collection.games ?? []);

      await offlineDb.lookupBundles.put({
        id: 'current',
        syncedAt: data.syncedAt,
        platforms: data.lookups.platforms ?? [],
        genres: data.lookups.genres ?? [],
        conditions: data.lookups.conditions ?? [],
        markets: data.lookups.markets ?? [],
        stores: data.lookups.stores ?? [],
        series: data.lookups.series ?? [],
        companies: data.lookups.companies ?? [],
        developers: data.lookups.developers ?? [],
        nfcFigureTypes: data.lookups.nfcFigureTypes ?? [],
        nfcFigureSeries: data.lookups.nfcFigureSeries ?? [],
        barcodes: data.lookups.barcodes ?? [],
        ancillaryCountsByGame,
        playlogs: data.collection.playlogs ?? [],
        wantedGames: data.collection.wantedGames ?? [],
        stashGames: data.collection.stashGames ?? [],
        hallOfFame: data.collection.hallOfFame ?? [],
        otherCategories: {
          platforms: data.collection.platforms ?? [],
          controllers: data.collection.controllers ?? [],
          accessories: data.collection.accessories ?? [],
          'emulation-consoles': data.collection.emulationConsoles ?? [],
          'nfc-figures': data.collection.nfcFigures ?? [],
          steelbooks: data.collection.steelbooks ?? [],
          guides: data.collection.guides ?? [],
          artbooks: data.collection.artbooks ?? [],
        },
      });
    }
  );

  // Persist ETag only after IndexedDB transaction succeeds so a partial/aborted sync never traps us on 304
  if (newEtag && typeof localStorage !== 'undefined') {
    localStorage.setItem(etagKey, newEtag);
  }

  return {
    syncedAt: data.syncedAt,
    gamesCount: (data.catalogGames ?? []).length,
    entriesCount: (data.collection.games ?? []).length,
  };
}

export async function queueOrExecuteMutation(
  action: OfflineMutation['action'],
  payload: Record<string, unknown>
): Promise<{ queuedOffline: boolean; tempId?: number }> {
  const mutation: OfflineMutation = {
    clientMutationId: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    action,
    payload,
    createdAt: new Date().toISOString(),
  };
  let assignedTempId: number | undefined;

  // Apply optimistic update to local IndexedDB immediately so offline store searches reflect the new purchase!
  if (action === 'CREATE_CATALOG_GAME') {
    const tempId = -Math.floor(Math.random() * 1_000_000);
    payload.tempId = tempId;
    const titleStr = String(payload.title ?? '');
    await offlineDb.catalogGames.put({
      id: tempId,
      title: titleStr,
      canonicalTitle: titleStr,
      localizedTitles: (payload.localizedTitles as CachedCatalogGame['localizedTitles']) ?? {
        es: titleStr,
        en: titleStr,
      },
      shortCode: payload.shortCode ? String(payload.shortCode) : null,
      originalPlatformId: payload.originalPlatformId ? Number(payload.originalPlatformId) : null,
      genreId: payload.genreId ? Number(payload.genreId) : null,
      releaseDateJp: payload.releaseDateJp ? String(payload.releaseDateJp) : null,
      releaseDateUs: payload.releaseDateUs ? String(payload.releaseDateUs) : null,
      releaseDateEu: payload.releaseDateEu ? String(payload.releaseDateEu) : null,
      companyId: payload.companyId ? Number(payload.companyId) : null,
      developerId: payload.developerId ? Number(payload.developerId) : null,
      seriesId: payload.seriesId ? Number(payload.seriesId) : null,
      igdbId: null,
      coverUrl: payload.coverUrl ? String(payload.coverUrl) : null,
    });
  } else if (action === 'CREATE_GAME_ENTRY' || action === 'UPDATE_GAME_ENTRY') {
    const entryId =
      action === 'UPDATE_GAME_ENTRY' && payload.id
        ? Number(payload.id)
        : -Math.floor(Math.random() * 1_000_000);
    if (action === 'CREATE_GAME_ENTRY') {
      payload.tempId = entryId;
      assignedTempId = entryId;
    }
    await offlineDb.gameEntries.put({
      id: entryId,
      gameId: Number(payload.gameId),
      platformId: payload.platformId ? Number(payload.platformId) : null,
      purchaseDate: payload.purchaseDate
        ? String(payload.purchaseDate)
        : new Date().toISOString().slice(0, 10),
      price: payload.price !== undefined && payload.price !== null ? Number(payload.price) : null,
      storeId: payload.storeId ? Number(payload.storeId) : null,
      marketId: payload.marketId ? Number(payload.marketId) : null,
      conditionId: payload.conditionId ? Number(payload.conditionId) : null,
      ownershipType: (payload.ownershipType as OwnershipType) ?? 'physical',
      isSpecialEdition: Boolean(payload.isSpecialEdition),
      isFamilyShared: Boolean(payload.isFamilyShared),
      barcode: payload.barcode ? String(payload.barcode) : null,
      notes: payload.notes ? String(payload.notes) : null,
      imageUrl: payload.imageUrl ? String(payload.imageUrl) : null,
    });
  } else if (action === 'UPSERT_PLAYLOG' || action === 'DELETE_PLAYLOG') {
    const bundle = await offlineDb.lookupBundles.get('current');
    if (bundle) {
      const prevPlaylogs = bundle.playlogs ?? [];
      if (action === 'DELETE_PLAYLOG') {
        const delId = Number(payload.id);
        await offlineDb.lookupBundles.put({
          ...bundle,
          playlogs: prevPlaylogs.filter((p) => p.id !== delId),
        });
      } else {
        const playlogId = payload.id ? Number(payload.id) : -Math.floor(Math.random() * 1_000_000);
        if (!payload.id) {
          payload.tempId = playlogId;
          assignedTempId = playlogId;
        }
        const optimistic: CachedGamePlaylog = {
          id: playlogId,
          gameId: Number(payload.gameId),
          platformId: payload.platformId ? Number(payload.platformId) : null,
          status: (payload.status as PlaylogStatus) ?? 'to_play',
          addedDate: payload.addedDate ? String(payload.addedDate) : null,
          startedDate: payload.startedDate ? String(payload.startedDate) : null,
          finishedDate: payload.finishedDate ? String(payload.finishedDate) : null,
          hoursPlayed:
            payload.hoursPlayed !== undefined && payload.hoursPlayed !== null
              ? Number(payload.hoursPlayed)
              : null,
          score:
            payload.score !== undefined && payload.score !== null ? Number(payload.score) : null,
          comments: payload.comments ? String(payload.comments) : null,
        };
        await offlineDb.lookupBundles.put({
          ...bundle,
          playlogs: [optimistic, ...prevPlaylogs.filter((p) => p.id !== playlogId)],
        });
      }
    }
  } else if (action === 'UPSERT_WANTED_GAME' || action === 'DELETE_WANTED_GAME') {
    const bundle = await offlineDb.lookupBundles.get('current');
    if (bundle) {
      const prevWanted = bundle.wantedGames ?? [];
      if (action === 'DELETE_WANTED_GAME') {
        const delId = Number(payload.id);
        await offlineDb.lookupBundles.put({
          ...bundle,
          wantedGames: prevWanted.filter((w) => w.id !== delId),
        });
      } else {
        const wantedId = payload.id ? Number(payload.id) : -Math.floor(Math.random() * 1_000_000);
        if (!payload.id) {
          payload.tempId = wantedId;
          assignedTempId = wantedId;
        }
        const existingWanted = prevWanted.find((w) => w.id === wantedId);
        const optimistic: CachedWantedGame = {
          id: wantedId,
          name: String(payload.name ?? ''),
          platformId: payload.platformId ? Number(payload.platformId) : null,
          maxPrice:
            payload.maxPrice !== undefined && payload.maxPrice !== null
              ? Number(payload.maxPrice)
              : null,
          gameId: payload.gameId ? Number(payload.gameId) : null,
          purchasedGameEntryId:
            payload.purchasedGameEntryId !== undefined
              ? payload.purchasedGameEntryId
                ? Number(payload.purchasedGameEntryId)
                : null
              : (existingWanted?.purchasedGameEntryId ?? null),
          addedDate: payload.addedDate ? String(payload.addedDate) : null,
        };
        await offlineDb.lookupBundles.put({
          ...bundle,
          wantedGames: [optimistic, ...prevWanted.filter((w) => w.id !== wantedId)],
        });
      }
    }
  } else if (action === 'UPSERT_STASH_GAME' || action === 'DELETE_STASH_GAME') {
    const bundle = await offlineDb.lookupBundles.get('current');
    if (bundle) {
      const prevStash = bundle.stashGames ?? [];
      if (action === 'DELETE_STASH_GAME') {
        const delId = Number(payload.id);
        await offlineDb.lookupBundles.put({
          ...bundle,
          stashGames: prevStash.filter((s) => s.id !== delId),
        });
      } else {
        const rawId = payload.id ? Number(payload.id) : 0;
        const hasExistingId = rawId !== 0;
        const stashId = hasExistingId
          ? rawId
          : payload.tempId && Number(payload.tempId) < 0
            ? Number(payload.tempId)
            : nextTempId();
        if (!hasExistingId) {
          payload.tempId = stashId;
          assignedTempId = stashId;
        }
        const optimistic: CachedStashGame = {
          id: stashId,
          title: String(payload.title ?? '').trim(),
          storeId: payload.storeId ? Number(payload.storeId) : null,
          platformId: payload.platformId ? Number(payload.platformId) : null,
          externalAppId: payload.externalAppId ? Number(payload.externalAppId) : null,
          notes: payload.notes ? String(payload.notes).trim() : null,
          addedDate: payload.addedDate ? String(payload.addedDate) : null,
        };
        await offlineDb.lookupBundles.put({
          ...bundle,
          stashGames: [optimistic, ...prevStash.filter((s) => s.id !== stashId)],
        });
      }
    }
  } else if (action === 'UPSERT_HALL_OF_FAME' || action === 'DELETE_HALL_OF_FAME') {
    const bundle = await offlineDb.lookupBundles.get('current');
    if (bundle) {
      const prevHof = bundle.hallOfFame ?? [];
      if (action === 'DELETE_HALL_OF_FAME') {
        const delId = Number(payload.id);
        await offlineDb.lookupBundles.put({
          ...bundle,
          hallOfFame: prevHof.filter((h) => h.id !== delId),
        });
      } else {
        const hofId = payload.id ? Number(payload.id) : -Math.floor(Math.random() * 1_000_000);
        const maxOrder = prevHof.reduce((m, h) => Math.max(m, h.sortOrder), -1);
        const entryId = Number(payload.gameEntryId);
        const existing = prevHof.find((h) => h.id === hofId || h.gameEntryId === entryId);
        if (!payload.id && !existing) {
          payload.tempId = hofId;
          assignedTempId = hofId;
        }
        const optimistic: CachedHallOfFameItem = {
          id: existing?.id ?? hofId,
          gameEntryId: entryId,
          reason: payload.reason ? String(payload.reason) : null,
          sortOrder: existing?.sortOrder ?? maxOrder + 1,
        };
        await offlineDb.lookupBundles.put({
          ...bundle,
          hallOfFame: [
            ...prevHof.filter(
              (h) => h.id !== optimistic.id && h.gameEntryId !== optimistic.gameEntryId
            ),
            optimistic,
          ].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id),
        });
      }
    }
  } else if (action === 'REORDER_HALL_OF_FAME') {
    const bundle = await offlineDb.lookupBundles.get('current');
    if (bundle && Array.isArray(payload.orderedIds)) {
      const orderMap = new Map((payload.orderedIds as number[]).map((id, idx) => [Number(id), idx]));
      const nextHof = (bundle.hallOfFame ?? [])
        .map((h) => (orderMap.has(h.id) ? { ...h, sortOrder: orderMap.get(h.id)! } : h))
        .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
      await offlineDb.lookupBundles.put({ ...bundle, hallOfFame: nextHof });
    }
  } else if (action === 'UPSERT_COLLECTION_ITEM') {
    const bundle = await offlineDb.lookupBundles.get('current');
    if (bundle) {
      const category = String(payload.category ?? '');
      const itemId = payload.id ? Number(payload.id) : -Math.floor(Math.random() * 1_000_000);
      const data = (payload.data ?? {}) as Record<string, unknown>;
      const other = { ...(bundle.otherCategories ?? {}) };
      const prevList = (other[category] ?? []) as Array<Record<string, unknown>>;
      const optimistic = { id: itemId, ...data };
      other[category] = [optimistic, ...prevList.filter((x) => Number(x.id) !== itemId)];

      const nextAncillary: CachedLookupBundle['ancillaryCountsByGame'] = {};
      const ensureAnc = (gid: number) => {
        if (!nextAncillary[gid]) {
          nextAncillary[gid] = { steelbooks: 0, guides: 0, artbooks: 0, nfcFigures: 0 };
        }
        return nextAncillary[gid];
      };
      for (const s of (other.steelbooks ?? []) as Array<{ gameId?: number | null }>) {
        if (s.gameId) ensureAnc(Number(s.gameId)).steelbooks += 1;
      }
      for (const g of (other.guides ?? []) as Array<{ gameId?: number | null }>) {
        if (g.gameId) ensureAnc(Number(g.gameId)).guides += 1;
      }
      for (const a of (other.artbooks ?? []) as Array<{ gameId?: number | null }>) {
        if (a.gameId) ensureAnc(Number(a.gameId)).artbooks += 1;
      }
      for (const n of (other['nfc-figures'] ?? []) as Array<{ gameId?: number | null }>) {
        if (n.gameId) ensureAnc(Number(n.gameId)).nfcFigures += 1;
      }

      await offlineDb.lookupBundles.put({
        ...bundle,
        otherCategories: other,
        ancillaryCountsByGame: nextAncillary,
      });
    }
  } else if (action === 'DELETE_COLLECTION_ITEM') {
    const category = String(payload.category ?? '');
    const itemId = Number(payload.id);
    if (category === 'games') {
      await offlineDb.gameEntries.delete(itemId);
    } else {
      const bundle = await offlineDb.lookupBundles.get('current');
      if (bundle) {
        const other = { ...(bundle.otherCategories ?? {}) };
        const prevList = (other[category] ?? []) as Array<Record<string, unknown>>;
        other[category] = prevList.filter((x) => Number(x.id) !== itemId);
        await offlineDb.lookupBundles.put({
          ...bundle,
          otherCategories: other,
        });
      }
    }
  } else if (action === 'DELETE_CATALOG_GAME') {
    const gameId = Number(payload.id);
    if (gameId) {
      await offlineDb.catalogGames.delete(gameId);
    }
  } else if (action === 'UPSERT_CATALOG_ENTITY') {
    const entityType = String(payload.entityType ?? '');
    const rawId = payload.id ? Number(payload.id) : 0;
    const hasExistingId = rawId !== 0;
    const entityId = hasExistingId
      ? rawId
      : payload.tempId && Number(payload.tempId) < 0
        ? Number(payload.tempId)
        : nextTempId();
    if (!hasExistingId) {
      payload.tempId = entityId;
      assignedTempId = entityId;
    }
    const data = (payload.data ?? {}) as Record<string, unknown>;
    const bundle = await offlineDb.lookupBundles.get('current');
    if (bundle) {
      const next = { ...bundle };
      const upsertById = <T extends { id: number }>(list: T[], item: T): T[] =>
        hasExistingId ? list.map((x) => (x.id === entityId ? item : x)) : [...list, item];

      if (entityType === 'platforms') {
        next.platforms = upsertById(bundle.platforms, {
          id: entityId,
          abbreviation: String(data.abbreviation ?? ''),
          name: String(data.name ?? ''),
          companyId: data.companyId ? Number(data.companyId) : null,
          generation: data.generation !== null && data.generation !== undefined && data.generation !== '' ? Number(data.generation) : null,
          releaseDateJp: data.releaseDateJp ? String(data.releaseDateJp) : null,
          releaseDateUs: data.releaseDateUs ? String(data.releaseDateUs) : null,
          releaseDateEu: data.releaseDateEu ? String(data.releaseDateEu) : null,
        });
      } else if (entityType === 'stores') {
        next.stores = upsertById(bundle.stores, {
          id: entityId,
          name: String(data.name ?? ''),
          websiteUrl: data.websiteUrl ? String(data.websiteUrl) : null,
          isDigital: Boolean(data.isDigital),
        });
      } else if (entityType === 'companies') {
        next.companies = upsertById(bundle.companies, {
          id: entityId,
          name: String(data.name ?? ''),
          websiteUrl: data.websiteUrl ? String(data.websiteUrl) : null,
        });
      } else if (entityType === 'developers') {
        next.developers = upsertById(bundle.developers, {
          id: entityId,
          name: String(data.name ?? ''),
          websiteUrl: data.websiteUrl ? String(data.websiteUrl) : null,
        });
      } else if (entityType === 'nfcTypes') {
        next.nfcFigureTypes = upsertById(bundle.nfcFigureTypes, {
          id: entityId,
          name: String(data.name ?? ''),
          companyId: data.companyId ? Number(data.companyId) : null,
        });
      } else if (entityType === 'nfcSeries') {
        next.nfcFigureSeries = upsertById(bundle.nfcFigureSeries, {
          id: entityId,
          name: String(data.name ?? ''),
          typeId: data.typeId ? Number(data.typeId) : null,
          companyId: data.companyId ? Number(data.companyId) : null,
        });
      } else if (entityType === 'series') {
        next.series = upsertById(bundle.series, {
          id: entityId,
          name: String(data.name ?? ''),
          companyId: data.companyId ? Number(data.companyId) : null,
          developerId: data.developerId ? Number(data.developerId) : null,
        });
      } else if (entityType === 'genres') {
        next.genres = upsertById(bundle.genres, {
          id: entityId,
          code: String(data.code ?? ''),
          nameEs: String(data.nameEs ?? ''),
          nameEn: String(data.nameEn ?? ''),
        });
      }
      await offlineDb.lookupBundles.put(next);
    }
  } else if (action === 'DELETE_CATALOG_ENTITY') {
    const entityType = String(payload.entityType ?? '');
    const entityId = Number(payload.id);
    const bundle = await offlineDb.lookupBundles.get('current');
    if (bundle && entityId) {
      const next = { ...bundle };
      if (entityType === 'platforms') next.platforms = bundle.platforms.filter((x) => x.id !== entityId);
      else if (entityType === 'stores') next.stores = bundle.stores.filter((x) => x.id !== entityId);
      else if (entityType === 'nfcTypes')
        next.nfcFigureTypes = bundle.nfcFigureTypes.filter((x) => x.id !== entityId);
      else if (entityType === 'nfcSeries')
        next.nfcFigureSeries = bundle.nfcFigureSeries.filter((x) => x.id !== entityId);
      else if (entityType === 'series') next.series = bundle.series.filter((x) => x.id !== entityId);
      else if (entityType === 'companies')
        next.companies = bundle.companies.filter((x) => x.id !== entityId);
      else if (entityType === 'developers')
        next.developers = bundle.developers.filter((x) => x.id !== entityId);
      else if (entityType === 'genres') next.genres = bundle.genres.filter((x) => x.id !== entityId);
      await offlineDb.lookupBundles.put(next);
    }
  } else if (action === 'LINK_BARCODE') {
    const bundle = await offlineDb.lookupBundles.get('current');
    if (bundle && payload.barcode && payload.gameId) {
      const prevBarcodes = bundle.barcodes ?? [];
      await offlineDb.lookupBundles.put({
        ...bundle,
        barcodes: [
          ...prevBarcodes.filter((b) => b.barcode !== String(payload.barcode)),
          {
            barcode: String(payload.barcode),
            gameId: Number(payload.gameId),
            platformId: payload.platformId ? Number(payload.platformId) : null,
            marketId: payload.marketId ? Number(payload.marketId) : null,
          },
        ],
      });
    }
  } else if (action === 'DELETE_BARCODE') {
    const bundle = await offlineDb.lookupBundles.get('current');
    const cleanCode = String(payload.barcode ?? '').trim();
    if (bundle && cleanCode) {
      await offlineDb.lookupBundles.put({
        ...bundle,
        barcodes: (bundle.barcodes ?? []).filter((b) => b.barcode !== cleanCode),
      });
    }
  } else if (action === 'UPDATE_GAME_OVERRIDE') {
    const gameId = Number(payload.gameId);
    if (gameId > 0) {
      await offlineDb.catalogGames.update(gameId, {
        ...(payload.title ? { title: String(payload.title) } : {}),
        ...(payload.coverUrl !== undefined
          ? { coverUrl: payload.coverUrl ? String(payload.coverUrl) : null }
          : {}),
        ...(payload.shortCode !== undefined
          ? { shortCode: payload.shortCode ? String(payload.shortCode) : null }
          : {}),
        ...(payload.companyId !== undefined
          ? { companyId: payload.companyId ? Number(payload.companyId) : null }
          : {}),
        ...(payload.developerId !== undefined
          ? { developerId: payload.developerId ? Number(payload.developerId) : null }
          : {}),
        ...(payload.genreId !== undefined
          ? { genreId: payload.genreId ? Number(payload.genreId) : null }
          : {}),
        ...(payload.seriesId !== undefined
          ? { seriesId: payload.seriesId ? Number(payload.seriesId) : null }
          : {}),
        ...(payload.releaseDateJp !== undefined
          ? { releaseDateJp: payload.releaseDateJp ? String(payload.releaseDateJp) : null }
          : {}),
        ...(payload.releaseDateUs !== undefined
          ? { releaseDateUs: payload.releaseDateUs ? String(payload.releaseDateUs) : null }
          : {}),
        ...(payload.releaseDateEu !== undefined
          ? { releaseDateEu: payload.releaseDateEu ? String(payload.releaseDateEu) : null }
          : {}),
        ...(payload.localizedTitles
          ? { localizedTitles: payload.localizedTitles as CachedCatalogGame['localizedTitles'] }
          : {}),
        hasUserOverride: true,
      });
    }
  }

  await offlineDb.mutationQueue.put(mutation);

  // Always attempt an immediate flush instead of trusting navigator.onLine
  // (mobile browsers over Tailscale/VPN can report navigator.onLine === false while the API is reachable).
  try {
    await flushOfflineMutationQueue();
    return { queuedOffline: false, tempId: assignedTempId };
  } catch {
    return { queuedOffline: true, tempId: assignedTempId };
  }
}

let flushInFlight: Promise<number> | null = null;
let flushNeedsRerun = false;

export async function flushOfflineMutationQueue(): Promise<number> {
  if (flushInFlight) {
    flushNeedsRerun = true;
    return flushInFlight;
  }

  flushInFlight = (async () => {
    let totalApplied = 0;

    do {
      flushNeedsRerun = false;
      const allPending = await offlineDb.mutationQueue.toArray();
      const pending = allPending.filter((m) => !m.lastError);
      if (pending.length === 0) break;

      const res = await fetch('/api/v1/sync/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mutations: pending }),
        signal: AbortSignal.timeout(20000),
      });

      if (!res.ok) {
        throw new SyncHttpError(res.status, `Failed to push offline mutations (HTTP ${res.status})`);
      }
      const result = (await res.json()) as SyncPushResponse;
      if (result.appliedIds?.length) {
        await offlineDb.mutationQueue.bulkDelete(result.appliedIds);
        totalApplied += result.appliedIds.length;
      }
      if (result.failed?.length) {
        console.error('Offline sync push reported failed mutations:', result.failed);
        for (const f of result.failed) {
          await offlineDb.mutationQueue.update(f.clientMutationId, { lastError: f.error });
        }
      }
    } while (flushNeedsRerun);

    return totalApplied;
  })();

  try {
    return await flushInFlight;
  } finally {
    flushInFlight = null;
    flushNeedsRerun = false;
  }
}
