import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { getDb } from '../db/client.js';
import * as schema from '../db/schema.js';
import { authenticateOrDefault } from './auth.js';

export async function registerAnalyticsRoutes(app: FastifyInstance) {
  app.get('/api/v1/analytics/summary', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const query = request.query as { includeFamily?: string };
    const includeFamily = query.includeFamily !== 'false';
    const db = await getDb();

    const [
      gamesList,
      platformsOwned,
      controllers,
      accessories,
      emulationConsoles,
      nfcFigures,
      steelbooks,
      guides,
      artbooks,
      platformsCatalog,
      storesCatalog,
    ] = await Promise.all([
      db.select().from(schema.gameEntries).where(eq(schema.gameEntries.userId, jwtUser.id)),
      db.select().from(schema.platformEntries).where(eq(schema.platformEntries.userId, jwtUser.id)),
      db.select().from(schema.controllerEntries).where(eq(schema.controllerEntries.userId, jwtUser.id)),
      db.select().from(schema.accessoryEntries).where(eq(schema.accessoryEntries.userId, jwtUser.id)),
      db.select().from(schema.emulationConsoleEntries).where(eq(schema.emulationConsoleEntries.userId, jwtUser.id)),
      db.select().from(schema.nfcFigureEntries).where(eq(schema.nfcFigureEntries.userId, jwtUser.id)),
      db.select().from(schema.steelbookEntries).where(eq(schema.steelbookEntries.userId, jwtUser.id)),
      db.select().from(schema.guideEntries).where(eq(schema.guideEntries.userId, jwtUser.id)),
      db.select().from(schema.artbookEntries).where(eq(schema.artbookEntries.userId, jwtUser.id)),
      db.select().from(schema.platforms),
      db.select().from(schema.stores),
    ]);

    const filteredGames = includeFamily ? gamesList : gamesList.filter((g) => !g.isFamilyShared);
    const filteredNfc = includeFamily ? nfcFigures : nfcFigures.filter((n) => !n.isFamilyShared);

    const sumPrice = (items: { price: string | null }[]) =>
      Number(items.reduce((acc, item) => acc + (item.price ? Number(item.price) : 0), 0).toFixed(2));

    const categoryBreakdown = [
      {
        category: 'games',
        count: filteredGames.length,
        totalSpent: sumPrice(filteredGames),
        avgPrice:
          filteredGames.length > 0
            ? Number((sumPrice(filteredGames) / filteredGames.length).toFixed(2))
            : 0,
      },
      {
        category: 'platforms',
        count: platformsOwned.length,
        totalSpent: sumPrice(platformsOwned),
        avgPrice:
          platformsOwned.length > 0
            ? Number((sumPrice(platformsOwned) / platformsOwned.length).toFixed(2))
            : 0,
      },
      {
        category: 'controllers',
        count: controllers.length,
        totalSpent: sumPrice(controllers),
        avgPrice:
          controllers.length > 0
            ? Number((sumPrice(controllers) / controllers.length).toFixed(2))
            : 0,
      },
      {
        category: 'accessories',
        count: accessories.length,
        totalSpent: sumPrice(accessories),
        avgPrice:
          accessories.length > 0
            ? Number((sumPrice(accessories) / accessories.length).toFixed(2))
            : 0,
      },
      {
        category: 'emulation-consoles',
        count: emulationConsoles.length,
        totalSpent: sumPrice(emulationConsoles),
        avgPrice:
          emulationConsoles.length > 0
            ? Number((sumPrice(emulationConsoles) / emulationConsoles.length).toFixed(2))
            : 0,
      },
      {
        category: 'nfc-figures',
        count: filteredNfc.length,
        totalSpent: sumPrice(filteredNfc),
        avgPrice:
          filteredNfc.length > 0
            ? Number((sumPrice(filteredNfc) / filteredNfc.length).toFixed(2))
            : 0,
      },
      {
        category: 'steelbooks',
        count: steelbooks.length,
        totalSpent: sumPrice(steelbooks),
        avgPrice:
          steelbooks.length > 0
            ? Number((sumPrice(steelbooks) / steelbooks.length).toFixed(2))
            : 0,
      },
      {
        category: 'guides',
        count: guides.length,
        totalSpent: sumPrice(guides),
        avgPrice:
          guides.length > 0 ? Number((sumPrice(guides) / guides.length).toFixed(2)) : 0,
      },
      {
        category: 'artbooks',
        count: artbooks.length,
        totalSpent: sumPrice(artbooks),
        avgPrice:
          artbooks.length > 0 ? Number((sumPrice(artbooks) / artbooks.length).toFixed(2)) : 0,
      },
    ];

    const totalItems = categoryBreakdown.reduce((acc, c) => acc + c.count, 0);
    const totalSpent = Number(
      categoryBreakdown.reduce((acc, c) => acc + c.totalSpent, 0).toFixed(2)
    );

    // Yearly spending (replaces legacy Access queries: gastado en 2014, 2015, 2016, etc.)
    const byYearMap = new Map<string, { year: string; gamesCount: number; gamesSpent: number; totalCount: number; totalSpent: number }>();

    const recordYearSpend = (purchaseDate: string | null, priceStr: string | null, isGame: boolean) => {
      const year = purchaseDate && purchaseDate.length >= 4 ? purchaseDate.slice(0, 4) : 'Unknown';
      const entry = byYearMap.get(year) ?? {
        year,
        gamesCount: 0,
        gamesSpent: 0,
        totalCount: 0,
        totalSpent: 0,
      };
      const p = priceStr ? Number(priceStr) : 0;
      entry.totalCount += 1;
      entry.totalSpent = Number((entry.totalSpent + p).toFixed(2));
      if (isGame) {
        entry.gamesCount += 1;
        entry.gamesSpent = Number((entry.gamesSpent + p).toFixed(2));
      }
      byYearMap.set(year, entry);
    };

    for (const g of filteredGames) recordYearSpend(g.purchaseDate, g.price, true);
    for (const p of platformsOwned) recordYearSpend(p.purchaseDate, p.price, false);
    for (const c of controllers) recordYearSpend(c.purchaseDate, c.price, false);
    for (const a of accessories) recordYearSpend(a.purchaseDate, a.price, false);
    for (const e of emulationConsoles) recordYearSpend(e.purchaseDate, e.price, false);
    for (const n of filteredNfc) recordYearSpend(n.purchaseDate, n.price, false);
    for (const s of steelbooks) recordYearSpend(s.purchaseDate, s.price, false);
    for (const gu of guides) recordYearSpend(gu.purchaseDate, gu.price, false);
    for (const ar of artbooks) recordYearSpend(ar.purchaseDate, ar.price, false);

    const byYear = Array.from(byYearMap.values()).sort((a, b) => a.year.localeCompare(b.year));

    // Games by platform breakdown
    const platformMap = new Map(platformsCatalog.map((p) => [p.id, p]));
    const byPlatformMap = new Map<number, { platformId: number; abbreviation: string; name: string; count: number; totalSpent: number }>();
    for (const g of filteredGames) {
      if (!g.platformId) continue;
      const plat = platformMap.get(g.platformId);
      if (!plat) continue;
      const cur = byPlatformMap.get(plat.id) ?? {
        platformId: plat.id,
        abbreviation: plat.abbreviation,
        name: plat.name,
        count: 0,
        totalSpent: 0,
      };
      cur.count += 1;
      cur.totalSpent = Number((cur.totalSpent + (g.price ? Number(g.price) : 0)).toFixed(2));
      byPlatformMap.set(plat.id, cur);
    }
    const byPlatform = Array.from(byPlatformMap.values()).sort((a, b) => b.count - a.count);

    // Top Stores breakdown
    const storeMap = new Map(storesCatalog.map((s) => [s.id, s]));
    const byStoreMap = new Map<number, { storeId: number; name: string; count: number; totalSpent: number }>();
    for (const g of filteredGames) {
      if (!g.storeId) continue;
      const st = storeMap.get(g.storeId);
      if (!st) continue;
      const cur = byStoreMap.get(st.id) ?? {
        storeId: st.id,
        name: st.name,
        count: 0,
        totalSpent: 0,
      };
      cur.count += 1;
      cur.totalSpent = Number((cur.totalSpent + (g.price ? Number(g.price) : 0)).toFixed(2));
      byStoreMap.set(st.id, cur);
    }
    const byStore = Array.from(byStoreMap.values()).sort((a, b) => b.count - a.count);

    return {
      totalItems,
      totalSpent,
      avgItemPrice: totalItems > 0 ? Number((totalSpent / totalItems).toFixed(2)) : 0,
      categoryBreakdown,
      byYear,
      byPlatform,
      byStore: byStore.slice(0, 15),
    };
  });
}
