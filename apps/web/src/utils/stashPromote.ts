import {
  queueOrExecuteMutation,
  type CachedCatalogGame,
  type CachedStashGame,
} from '../db/offline-db.js';
import { normalizeSteamTitle } from './steamImport.js';

export interface PromoteStashResult {
  gameId: number;
  createdCatalogGame: boolean;
  entryId: number;
}

/**
 * Promotes a lightweight Stash game into the main GameVault collection:
 * 1. Matches an existing catalog game by normalized title (or creates one if missing).
 * 2. Creates a digital copy in `game_entries` (price: 0, purchaseDate: addedDate, notes preserved).
 * 3. Deletes the row from `stash_games`.
 * All steps work offline-first via `queueOrExecuteMutation` and negative temp-ID mapping.
 */
export async function promoteStashGameToCollection(opts: {
  stashGame: CachedStashGame;
  catalogGames: CachedCatalogGame[];
  defaultPcPlatformId: number | null;
  loadFromIndexedDb: () => Promise<void>;
}): Promise<PromoteStashResult> {
  const { stashGame, catalogGames, defaultPcPlatformId, loadFromIndexedDb } = opts;

  const targetNorm = normalizeSteamTitle(stashGame.title);
  const existingGame =
    catalogGames.find((g) => {
      const candidates = [
        g.title,
        g.canonicalTitle,
        g.localizedTitles?.es,
        g.localizedTitles?.en,
      ].filter((s): s is string => Boolean(s));
      return candidates.some((c) => normalizeSteamTitle(c) === targetNorm);
    }) ?? null;

  let gameId = existingGame?.id ?? 0;
  let createdCatalogGame = false;
  const targetPlatformId = stashGame.platformId ?? defaultPcPlatformId;

  if (!gameId) {
    const createPayload = {
      title: stashGame.title.trim(),
      localizedTitles: { es: stashGame.title.trim(), en: stashGame.title.trim() },
      originalPlatformId: targetPlatformId,
      coverUrl: stashGame.externalAppId
        ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${stashGame.externalAppId}/library_600x900_2x.jpg`
        : null,
    };
    const res = await queueOrExecuteMutation('CREATE_CATALOG_GAME', createPayload);
    gameId = res.tempId ?? 0;
    createdCatalogGame = true;
    if (!gameId) {
      throw new Error('Failed to create catalog game for promoted stash item');
    }
  }

  const notesParts: string[] = [];
  if (stashGame.externalAppId) {
    notesParts.push(`Steam AppID: ${stashGame.externalAppId}`);
  }
  if (stashGame.notes?.trim()) {
    notesParts.push(stashGame.notes.trim());
  }

  const entryRes = await queueOrExecuteMutation('CREATE_GAME_ENTRY', {
    gameId,
    platformId: targetPlatformId,
    storeId: stashGame.storeId ?? null,
    ownershipType: 'digital',
    conditionId: null,
    marketId: null,
    purchaseDate: stashGame.addedDate ?? null,
    price: 0,
    notes: notesParts.length > 0 ? notesParts.join(' | ') : null,
  });

  await queueOrExecuteMutation('DELETE_STASH_GAME', { id: stashGame.id });
  await loadFromIndexedDb();

  return {
    gameId,
    createdCatalogGame,
    entryId: entryRes.tempId ?? 0,
  };
}
