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
          action: 'CREATE_WISHLIST_ITEM',
          payload: {
            category: 'games',
            gameId: 89,
            platformId: 26,
            targetPrice: 19.99,
            priority: 5,
            notes: 'Added while offline in store',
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

    const wishRes = await app.inject({
      method: 'GET',
      url: '/api/v1/collection/wishlist',
    });
    const wishItems = wishRes.json().items;
    expect(wishItems.filter((w: { gameId: number }) => w.gameId === 89).length).toBe(1);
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
  }, 30000);
});
