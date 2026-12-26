import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { runAccessImport } from '../src/scripts/import-access.js';
import { buildServer } from '../src/server.js';
import { closeDb } from '../src/db/client.js';

describe('GameVault Migration & Backend API Integration Tests', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    // Use an in-memory PGlite PostgreSQL instance and run the full Videojuegos.accdb migration
    await runAccessImport('memory://');
    app = await buildServer();
    await app.ready();
  }, 60000);

  afterAll(async () => {
    if (app) await app.close();
    await closeDb();
  });

  it('migrates all 2,565 catalog games, 38 platforms, and 4,027 game entries from Videojuegos.accdb', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/analytics/summary?includeFamily=true',
    });
    expect(res.statusCode).toBe(200);
    const data = res.json();

    const byCat = Object.fromEntries(
      data.categoryBreakdown.map((c: { category: string; count: number }) => [c.category, c.count])
    );
    expect(byCat['games']).toBe(4027);
    expect(byCat['platforms']).toBe(176);
    expect(byCat['controllers']).toBe(229);
    expect(byCat['accessories']).toBe(84);
    expect(byCat['emulation-consoles']).toBe(14);
    expect(byCat['nfc-figures']).toBe(261);
    expect(byCat['steelbooks']).toBe(86);
    expect(byCat['guides']).toBe(99);
    expect(byCat['artbooks']).toBe(83);
    expect(data.totalItems).toBe(5059);
  });

  it('filters out Familia items when includeFamily=false', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/analytics/summary?includeFamily=false',
    });
    expect(res.statusCode).toBe(200);
    const data = res.json();
    const byCat = Object.fromEntries(
      data.categoryBreakdown.map((c: { category: string; count: number }) => [c.category, c.count])
    );
    // 4027 total - 196 family games = 3831 personal games
    expect(byCat['games']).toBe(3831);
    // 261 total - 124 family NFC figures = 137 personal NFC figures
    expect(byCat['nfc-figures']).toBe(137);
  });

  it('returns bilingual lookups (Spanish vs English) and split regional release dates (JP, US, EU)', async () => {
    const esRes = await app.inject({
      method: 'GET',
      url: '/api/v1/catalog/lookups?locale=es',
    });
    const enRes = await app.inject({
      method: 'GET',
      url: '/api/v1/catalog/lookups?locale=en',
    });
    expect(esRes.statusCode).toBe(200);
    expect(enRes.statusCode).toBe(200);

    const esData = esRes.json();
    const enData = enRes.json();

    expect(esData.platforms.length).toBe(38);
    const nes = esData.platforms.find((p: { abbreviation: string }) => p.abbreviation === 'NES');
    expect(nes.releaseDateEu).toBe('1986-09-01');
    expect(nes).toHaveProperty('releaseDateJp');
    expect(nes).toHaveProperty('releaseDateUs');

    const cond1Es = esData.conditions.find((c: { id: number }) => c.id === 1);
    const cond1En = enData.conditions.find((c: { id: number }) => c.id === 1);
    expect(cond1Es.name).toBe('Nuevo (precintado)');
    expect(cond1En.name).toBe('Brand New (Sealed)');
  });

  it('searches games by Diminutivo (shortCode e.g. D2:LoD) and checks in-store ownership status', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/collection/check-ownership?q=D2:LoD',
    });
    expect(res.statusCode).toBe(200);
    const data = res.json();
    expect(data.total).toBeGreaterThanOrEqual(1);
    const diablo = data.results.find(
      (r: { game: { shortCode: string } }) => r.game.shortCode === 'D2:LoD'
    );
    expect(diablo).toBeDefined();
    expect(diablo.game.title).toContain('Diablo II');
    expect(diablo.game.releaseDateEu).toBe('2001-06-29');
  });

  it('supports Hybrid Catalog Per-User Overrides with split regional release dates without mutating other users', async () => {
    // Override game #89 (Diablo II: Lord of Destruction) for user 1
    const putRes = await app.inject({
      method: 'PUT',
      url: '/api/v1/catalog/games/89/override',
      payload: {
        title: 'Diablo II: LoD (Edición Personalizada)',
        releaseDateJp: '2001-06-29',
        releaseDateUs: '2001-06-27',
        releaseDateEu: '2001-06-29',
      },
    });
    expect(putRes.statusCode).toBe(200);
    const updated = putRes.json();
    expect(updated.title).toBe('Diablo II: LoD (Edición Personalizada)');
    expect(updated.releaseDateUs).toBe('2001-06-27');
    expect(updated.hasUserOverride).toBe(true);
  });

  it('strips purchase prices and store info from the public collection showcase endpoint', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/public/u/mmira',
    });
    expect(res.statusCode).toBe(200);
    const data = res.json();
    expect(data.profile.username).toBe('mmira');
    expect(data.counts.games).toBe(4027);
    expect(data.games.length).toBeGreaterThan(0);
    expect(data.games[0]).not.toHaveProperty('price');
    expect(data.games[0]).not.toHaveProperty('store');
    expect(data.games[0]).not.toHaveProperty('storeId');
  });

  it('processes offline mutation batches idempotently via /api/v1/sync/push', async () => {
    const clientMutationId = 'offline-test-mut-001';
    const payload = {
      mutations: [
        {
          clientMutationId,
          action: 'UPSERT_COLLECTION_ITEM',
          payload: {
            category: 'steelbooks',
            data: {
              gameId: 89,
              platformId: 26,
              price: 19.99,
              details: 'Added while offline in store',
            },
          },
          createdAt: new Date().toISOString(),
        },
      ],
    };

    const firstPush = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/push',
      payload,
    });
    expect(firstPush.statusCode).toBe(200);
    expect(firstPush.json().processedCount).toBe(1);

    // Pushing the exact same mutation ID a second time must be a no-op
    const secondPush = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/push',
      payload,
    });
    expect(secondPush.statusCode).toBe(200);

    const steelRes = await app.inject({
      method: 'GET',
      url: '/api/v1/collection/steelbooks',
    });
    const steelItems = steelRes.json().items;
    expect(
      steelItems.filter(
        (s: { gameId: number; details?: string | null }) =>
          s.gameId === 89 && s.details === 'Added while offline in store'
      ).length
    ).toBe(1);
  });

  it('sorts collection items by any field (asc/desc) including price, title, platform, condition, and purchaseDate', async () => {
    const priceDescRes = await app.inject({
      method: 'GET',
      url: '/api/v1/collection/games?sortBy=price&sortDir=desc&limit=5',
    });
    expect(priceDescRes.statusCode).toBe(200);
    const priceDescItems = priceDescRes.json().items;
    expect(priceDescItems.length).toBe(5);
    expect(priceDescItems[0].price).toBeGreaterThanOrEqual(priceDescItems[1].price);

    const condAscRes = await app.inject({
      method: 'GET',
      url: '/api/v1/collection/games?sortBy=condition&sortDir=asc&limit=5',
    });
    expect(condAscRes.statusCode).toBe(200);
    const condAscItems = condAscRes.json().items;
    // Grade 1 = Nuevo (precintado)
    expect(condAscItems[0].conditionId).toBe(1);
  });

  it('restores database and collection JSON backups and resets SERIAL sequences', async () => {
    // Seed a playlog, wanted game, and hall of fame entry first
    const playlogRes = await app.inject({
      method: 'POST',
      url: '/api/v1/playlogs',
      payload: { gameId: 89, platformId: 26, status: 'completed', score: 9.5 },
    });
    expect(playlogRes.statusCode).toBe(201);

    const wantedRes = await app.inject({
      method: 'POST',
      url: '/api/v1/wanted-games',
      payload: { name: 'Chrono Trigger', platformId: 15, maxPrice: 120 },
    });
    expect(wantedRes.statusCode).toBe(201);

    const entriesRes = await app.inject({
      method: 'GET',
      url: '/api/v1/collection/games?limit=1',
    });
    const firstEntryId = entriesRes.json().items[0].id as number;
    const hofRes = await app.inject({
      method: 'POST',
      url: '/api/v1/hall-of-fame',
      payload: { gameEntryId: firstEntryId, reason: 'All-time favorite' },
    });
    expect(hofRes.statusCode).toBe(201);

    // Pull snapshot and round-trip through restore-database + restore-collection
    const snapRes = await app.inject({ method: 'GET', url: '/api/v1/sync/snapshot?locale=es' });
    expect(snapRes.statusCode).toBe(200);
    const snap = snapRes.json();

    const restoreDbRes = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/restore-database',
      payload: {
        games: snap.catalogGames,
        ...snap.lookups,
      },
    });
    expect(restoreDbRes.statusCode).toBe(200);
    expect(restoreDbRes.json().restored).toBe(true);
    expect(restoreDbRes.json().counts.games).toBe(2565);

    const { emulationConsoles, nfcFigures, ...restCollection } = snap.collection;
    const restoreColRes = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/restore-collection',
      payload: {
        collection: {
          ...restCollection,
          'emulation-consoles': emulationConsoles,
          'nfc-figures': nfcFigures,
        },
        backlog: snap.collection.playlogs,
        hallOfFame: snap.collection.hallOfFame,
        wanted: snap.collection.wantedGames,
      },
    });
    expect(restoreColRes.statusCode).toBe(200);
    expect(restoreColRes.json().restored).toBe(true);
    expect(restoreColRes.json().counts.games).toBe(4027);
    expect(restoreColRes.json().counts.emulationConsoles).toBe(14);
    expect(restoreColRes.json().counts.nfcFigures).toBe(261);
    expect(restoreColRes.json().counts.hallOfFame).toBe(1);
    expect(restoreColRes.json().counts.backlog).toBeGreaterThanOrEqual(1);
    expect(restoreColRes.json().counts.wanted).toBeGreaterThanOrEqual(1);

    // Also round-trip through unified /api/v1/sync/restore-all
    const restoreAllRes = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/restore-all',
      payload: {
        type: 'gamevault-full-backup',
        version: 1,
        database: {
          games: snap.catalogGames,
          ...snap.lookups,
        },
        collectionData: {
          collection: {
            ...restCollection,
            'emulation-consoles': emulationConsoles,
            'nfc-figures': nfcFigures,
          },
          backlog: snap.collection.playlogs,
          hallOfFame: snap.collection.hallOfFame,
          wanted: snap.collection.wantedGames,
        },
      },
    });
    expect(restoreAllRes.statusCode).toBe(200);
    expect(restoreAllRes.json().restored).toBe(true);
    expect(restoreAllRes.json().counts.database.games).toBe(2565);
    expect(restoreAllRes.json().counts.collection.games).toBe(4027);
    expect(restoreAllRes.json().counts.collection.emulationConsoles).toBe(14);
    expect(restoreAllRes.json().counts.collection.nfcFigures).toBe(261);
    expect(restoreAllRes.json().counts.collection.hallOfFame).toBe(1);

    // Verify SERIAL sequences still increment cleanly after restore
    const postWanted = await app.inject({
      method: 'POST',
      url: '/api/v1/wanted-games',
      payload: { name: 'EarthBound', platformId: 15, maxPrice: 200 },
    });
    expect(postWanted.statusCode).toBe(201);

    const postCatalog = await app.inject({
      method: 'POST',
      url: '/api/v1/catalog/games',
      payload: { title: 'Restore Sequence Check', localizedTitles: { es: 'Restore Sequence Check', en: 'Restore Sequence Check' } },
    });
    expect(postCatalog.statusCode).toBe(201);
  }, 60000);

  it('resolves temporary negative gameId when UPDATE_GAME_ENTRY follows CREATE_CATALOG_GAME in sync/push', async () => {
    const snapBefore = await app.inject({ method: 'GET', url: '/api/v1/sync/snapshot' });
    expect(snapBefore.statusCode).toBe(200);
    const existingEntry = snapBefore.json().collection.games[0];
    expect(existingEntry).toBeDefined();

    const tempGameId = -234598;
    const pushRes = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/push',
      payload: {
        mutations: [
          {
            clientMutationId: `test-cat-${Date.now()}`,
            action: 'CREATE_CATALOG_GAME',
            payload: {
              tempId: tempGameId,
              title: 'Pokkén Tournament DX',
              localizedTitles: { es: 'Pokkén Tournament DX', en: 'Pokkén Tournament DX' },
            },
            createdAt: new Date().toISOString(),
          },
          {
            clientMutationId: `test-upd-${Date.now()}`,
            action: 'UPDATE_GAME_ENTRY',
            payload: {
              id: existingEntry.id,
              gameId: tempGameId,
            },
            createdAt: new Date().toISOString(),
          },
        ],
      },
    });
    expect(pushRes.statusCode).toBe(200);
    const pushJson = pushRes.json();
    expect(pushJson.appliedIds).toHaveLength(2);

    const snapAfter = await app.inject({ method: 'GET', url: '/api/v1/sync/snapshot' });
    expect(snapAfter.statusCode).toBe(200);
    const updatedEntry = snapAfter.json().collection.games.find(
      (g: { id: number }) => g.id === existingEntry.id
    );
    expect(updatedEntry).toBeDefined();
    expect(updatedEntry.gameId).toBeGreaterThan(0);
    expect(updatedEntry.gameId).not.toBe(existingEntry.gameId);
  });

  it('resolves temporary negative IDs across catalog entities, games, entries, playlogs, wanted, collection items, and HoF in a single sync/push batch', async () => {
    const ts = Date.now();
    const tempPlatformId = -91001;
    const tempStoreId = -91002;
    const tempGenreId = -91003;
    const tempGameId = -91004;
    const tempEntryId = -91005;
    const tempPlaylogId = -91006;
    const tempWantedId = -91007;
    const tempSteelbookId = -91008;
    const tempHofId = -91009;

    const pushRes = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/push',
      payload: {
        mutations: [
          {
            clientMutationId: `batch-plat-${ts}`,
            action: 'UPSERT_CATALOG_ENTITY',
            payload: {
              entityType: 'platforms',
              tempId: tempPlatformId,
              data: { name: 'OfflineTestPlatform', abbreviation: 'OTP' },
            },
            createdAt: new Date().toISOString(),
          },
          {
            clientMutationId: `batch-store-${ts}`,
            action: 'UPSERT_CATALOG_ENTITY',
            payload: {
              entityType: 'stores',
              tempId: tempStoreId,
              data: { name: 'OfflineTestStore', isDigital: false },
            },
            createdAt: new Date().toISOString(),
          },
          {
            clientMutationId: `batch-genre-${ts}`,
            action: 'UPSERT_CATALOG_ENTITY',
            payload: {
              entityType: 'genres',
              tempId: tempGenreId,
              data: { code: 'OFFGEN', nameEs: 'OfflineGenreEs', nameEn: 'OfflineGenreEn' },
            },
            createdAt: new Date().toISOString(),
          },
          {
            clientMutationId: `batch-game-${ts}`,
            action: 'CREATE_CATALOG_GAME',
            payload: {
              tempId: tempGameId,
              title: 'Offline Chain Game',
              localizedTitles: { es: 'Offline Chain Game', en: 'Offline Chain Game' },
              originalPlatformId: tempPlatformId,
              genreId: tempGenreId,
            },
            createdAt: new Date().toISOString(),
          },
          {
            clientMutationId: `batch-entry-${ts}`,
            action: 'CREATE_GAME_ENTRY',
            payload: {
              tempId: tempEntryId,
              gameId: tempGameId,
              platformId: tempPlatformId,
              storeId: tempStoreId,
              price: 49.99,
            },
            createdAt: new Date().toISOString(),
          },
          {
            clientMutationId: `batch-entry-upd-${ts}`,
            action: 'UPDATE_GAME_ENTRY',
            payload: {
              id: tempEntryId,
              notes: 'Edited offline after creation',
            },
            createdAt: new Date().toISOString(),
          },
          {
            clientMutationId: `batch-playlog-create-${ts}`,
            action: 'UPSERT_PLAYLOG',
            payload: {
              tempId: tempPlaylogId,
              gameId: tempGameId,
              platformId: tempPlatformId,
              status: 'playing',
            },
            createdAt: new Date().toISOString(),
          },
          {
            clientMutationId: `batch-playlog-upd-${ts}`,
            action: 'UPSERT_PLAYLOG',
            payload: {
              id: tempPlaylogId,
              gameId: tempGameId,
              platformId: tempPlatformId,
              status: 'completed',
              score: 9.5,
            },
            createdAt: new Date().toISOString(),
          },
          {
            clientMutationId: `batch-wanted-create-${ts}`,
            action: 'UPSERT_WANTED_GAME',
            payload: {
              tempId: tempWantedId,
              name: 'Offline Wanted',
              platformId: tempPlatformId,
              gameId: tempGameId,
              maxPrice: 30,
            },
            createdAt: new Date().toISOString(),
          },
          {
            clientMutationId: `batch-steelbook-create-${ts}`,
            action: 'UPSERT_COLLECTION_ITEM',
            payload: {
              category: 'steelbooks',
              tempId: tempSteelbookId,
              data: {
                gameId: tempGameId,
                platformId: tempPlatformId,
                storeId: tempStoreId,
                details: 'Initial offline steelbook',
              },
            },
            createdAt: new Date().toISOString(),
          },
          {
            clientMutationId: `batch-steelbook-upd-${ts}`,
            action: 'UPSERT_COLLECTION_ITEM',
            payload: {
              category: 'steelbooks',
              id: tempSteelbookId,
              data: {
                gameId: tempGameId,
                platformId: tempPlatformId,
                storeId: tempStoreId,
                details: 'Updated offline steelbook',
              },
            },
            createdAt: new Date().toISOString(),
          },
          {
            clientMutationId: `batch-hof-${ts}`,
            action: 'UPSERT_HALL_OF_FAME',
            payload: {
              tempId: tempHofId,
              gameEntryId: tempEntryId,
              reason: 'Offline HoF pick',
            },
            createdAt: new Date().toISOString(),
          },
        ],
      },
    });
    expect(pushRes.statusCode).toBe(200);
    expect(pushRes.json().appliedIds).toHaveLength(12);

    const snap = (await app.inject({ method: 'GET', url: '/api/v1/sync/snapshot' })).json();
    const createdGame = snap.catalogGames.find((g: { title: string }) => g.title === 'Offline Chain Game');
    expect(createdGame).toBeDefined();
    expect(createdGame.id).toBeGreaterThan(0);
    expect(createdGame.originalPlatformId).toBeGreaterThan(0);
    expect(createdGame.genreId).toBeGreaterThan(0);

    const createdEntry = snap.collection.games.find(
      (e: { gameId: number; notes: string | null }) =>
        e.gameId === createdGame.id && e.notes === 'Edited offline after creation'
    );
    expect(createdEntry).toBeDefined();
    expect(createdEntry.platformId).toBe(createdGame.originalPlatformId);
    expect(createdEntry.storeId).toBeGreaterThan(0);

    const createdPlaylogs = snap.collection.playlogs.filter(
      (p: { gameId: number }) => p.gameId === createdGame.id
    );
    expect(createdPlaylogs).toHaveLength(1);
    expect(createdPlaylogs[0].status).toBe('completed');

    const createdWanted = snap.collection.wantedGames.find(
      (w: { gameId: number | null; name: string }) =>
        w.gameId === createdGame.id && w.name === 'Offline Wanted'
    );
    expect(createdWanted).toBeDefined();

    const createdSteelbooks = snap.collection.steelbooks.filter(
      (s: { gameId: number | null }) => s.gameId === createdGame.id
    );
    expect(createdSteelbooks).toHaveLength(1);
    expect(createdSteelbooks[0].details).toBe('Updated offline steelbook');

    const createdHof = snap.collection.hallOfFame.find(
      (h: { gameEntryId: number; reason: string | null }) =>
        h.gameEntryId === createdEntry.id && h.reason === 'Offline HoF pick'
    );
    expect(createdHof).toBeDefined();
  });

  it('rejects unresolved negative IDs and invalid catalog entity payloads into failed[] instead of inserting duplicates', async () => {
    const ts = Date.now();
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/push',
      payload: {
        mutations: [
          {
            clientMutationId: `orphan-wanted-${ts}`,
            action: 'UPSERT_WANTED_GAME',
            payload: {
              id: -987654,
              name: 'Should Not Insert Duplicate',
            },
            createdAt: new Date().toISOString(),
          },
          {
            clientMutationId: `orphan-genre-${ts}`,
            action: 'UPSERT_CATALOG_ENTITY',
            payload: {
              entityType: 'genres',
              id: -987655,
              data: { code: 'DUP', nameEs: 'DupEs', nameEn: 'DupEn' },
            },
            createdAt: new Date().toISOString(),
          },
          {
            clientMutationId: `bad-genre-${ts}`,
            action: 'UPSERT_CATALOG_ENTITY',
            payload: {
              entityType: 'genres',
              data: { code: '' },
            },
            createdAt: new Date().toISOString(),
          },
        ],
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      appliedIds: string[];
      failedCount: number;
      failed: Array<{ clientMutationId: string; error: string }>;
    };
    expect(body.appliedIds).toHaveLength(0);
    expect(body.failedCount).toBe(3);
    expect(body.failed.map((f) => f.clientMutationId)).toEqual([
      `orphan-wanted-${ts}`,
      `orphan-genre-${ts}`,
      `bad-genre-${ts}`,
    ]);
  });
});
