import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { getDb } from '../db/client.js';
import * as schema from '../db/schema.js';
import { resolveEffectiveGame } from './catalog.js';

export async function registerPublicRoutes(app: FastifyInstance) {
  // Public Read-Only Collection Showcase (/api/v1/public/u/:username)
  // Strictly strips purchase prices, stores, and personal notes at the API boundary
  app.get('/api/v1/public/u/:username', async (request, reply) => {
    const { username } = request.params as { username: string };
    const query = request.query as { locale?: string };
    const locale: 'es' | 'en' = query.locale === 'en' ? 'en' : 'es';

    const db = await getDb();
    const [user] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.username, username));

    if (!user || !user.isPublicProfile) {
      return reply.status(404).send({ error: 'Public profile not found or private' });
    }

    const [
      allGames,
      userOverrides,
      platformsList,
      conditionsList,
      marketsList,
      gameEntriesList,
      platformEntriesList,
      controllersList,
      accessoriesList,
      emulationList,
      nfcList,
      steelbooksList,
      guidesList,
      artbooksList,
    ] = await Promise.all([
      db.select().from(schema.games),
      db.select().from(schema.userGameOverrides).where(eq(schema.userGameOverrides.userId, user.id)),
      db.select().from(schema.platforms),
      db.select().from(schema.conditions),
      db.select().from(schema.markets),
      db.select().from(schema.gameEntries).where(eq(schema.gameEntries.userId, user.id)),
      db.select().from(schema.platformEntries).where(eq(schema.platformEntries.userId, user.id)),
      db.select().from(schema.controllerEntries).where(eq(schema.controllerEntries.userId, user.id)),
      db.select().from(schema.accessoryEntries).where(eq(schema.accessoryEntries.userId, user.id)),
      db.select().from(schema.emulationConsoleEntries).where(eq(schema.emulationConsoleEntries.userId, user.id)),
      db.select().from(schema.nfcFigureEntries).where(eq(schema.nfcFigureEntries.userId, user.id)),
      db.select().from(schema.steelbookEntries).where(eq(schema.steelbookEntries.userId, user.id)),
      db.select().from(schema.guideEntries).where(eq(schema.guideEntries.userId, user.id)),
      db.select().from(schema.artbookEntries).where(eq(schema.artbookEntries.userId, user.id)),
    ]);

    const overrideMap = new Map(userOverrides.map((o) => [o.gameId, o]));
    const gameMap = new Map(
      allGames.map((g) => [g.id, resolveEffectiveGame(g, overrideMap.get(g.id), locale)])
    );
    const platformMap = new Map(platformsList.map((p) => [p.id, p]));
    const conditionMap = new Map(
      conditionsList.map((c) => [c.id, { id: c.id, name: locale === 'en' ? c.nameEn : c.nameEs }])
    );
    const marketMap = new Map(
      marketsList.map((m) => [m.id, { id: m.id, code: m.code, name: locale === 'en' ? m.nameEn : m.nameEs }])
    );

    // Strip price, storeId, purchaseDate, and private notes from public game entries
    const sanitizedGames = gameEntriesList.map((entry) => {
      const g = gameMap.get(entry.gameId);
      return {
        id: entry.id,
        gameId: entry.gameId,
        title: g?.title ?? `Game #${entry.gameId}`,
        shortCode: g?.shortCode ?? null,
        coverUrl: g?.coverUrl ?? null,
        releaseDateJp: g?.releaseDateJp ?? null,
        releaseDateUs: g?.releaseDateUs ?? null,
        releaseDateEu: g?.releaseDateEu ?? null,
        platform: entry.platformId ? platformMap.get(entry.platformId) ?? null : null,
        market: entry.marketId ? marketMap.get(entry.marketId) ?? null : null,
        condition: entry.conditionId ? conditionMap.get(entry.conditionId) ?? null : null,
        isSpecialEdition: entry.isSpecialEdition,
      };
    });

    return {
      profile: {
        username: user.username,
        displayName: user.displayName,
      },
      counts: {
        games: gameEntriesList.length,
        platforms: platformEntriesList.length,
        controllers: controllersList.length,
        accessories: accessoriesList.length,
        emulationConsoles: emulationList.length,
        nfcFigures: nfcList.length,
        steelbooks: steelbooksList.length,
        guides: guidesList.length,
        artbooks: artbooksList.length,
      },
      games: sanitizedGames.slice(0, 500),
    };
  });
}
