import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import {
  SyncPushBatchSchema,
  CreateGameEntrySchema,
  CreateWishlistItemSchema,
} from '@videogames-db/shared';
import { getDb, getDataVersion } from '../db/client.js';
import * as schema from '../db/schema.js';
import { authenticateOrDefault } from './auth.js';
import { resolveEffectiveGame } from './catalog.js';

export async function registerSyncRoutes(app: FastifyInstance) {
  // Download complete collection & catalog snapshot for IndexedDB offline mode
  app.get('/api/v1/sync/snapshot', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const query = request.query as { locale?: string };
    const locale: 'es' | 'en' = query.locale === 'en' ? 'en' : 'es';
    const etag = `"snap-${jwtUser.id}-${locale}-${getDataVersion()}"`;
    if (request.headers['if-none-match'] === etag) {
      return reply.status(304).send();
    }
    const db = await getDb();

    const [
      allGames,
      userOverrides,
      platformsList,
      genresList,
      conditionsList,
      marketsList,
      storesList,
      seriesList,
      companiesList,
      developersList,
      nfcTypesList,
      nfcSeriesList,
      barcodesList,
      gameEntriesList,
      platformEntriesList,
      controllerEntriesList,
      accessoryEntriesList,
      emulationConsoleEntriesList,
      nfcFigureEntriesList,
      steelbookEntriesList,
      guideEntriesList,
      artbookEntriesList,
      wishlistList,
      playlogsList,
    ] = await Promise.all([
      db.select().from(schema.games),
      db.select().from(schema.userGameOverrides).where(eq(schema.userGameOverrides.userId, jwtUser.id)),
      db.select().from(schema.platforms),
      db.select().from(schema.genres),
      db.select().from(schema.conditions),
      db.select().from(schema.markets),
      db.select().from(schema.stores),
      db.select().from(schema.series),
      db.select().from(schema.companies),
      db.select().from(schema.developers),
      db.select().from(schema.nfcFigureTypes),
      db.select().from(schema.nfcFigureSeries),
      db.select().from(schema.catalogBarcodes),
      db.select().from(schema.gameEntries).where(eq(schema.gameEntries.userId, jwtUser.id)),
      db.select().from(schema.platformEntries).where(eq(schema.platformEntries.userId, jwtUser.id)),
      db.select().from(schema.controllerEntries).where(eq(schema.controllerEntries.userId, jwtUser.id)),
      db.select().from(schema.accessoryEntries).where(eq(schema.accessoryEntries.userId, jwtUser.id)),
      db.select().from(schema.emulationConsoleEntries).where(eq(schema.emulationConsoleEntries.userId, jwtUser.id)),
      db.select().from(schema.nfcFigureEntries).where(eq(schema.nfcFigureEntries.userId, jwtUser.id)),
      db.select().from(schema.steelbookEntries).where(eq(schema.steelbookEntries.userId, jwtUser.id)),
      db.select().from(schema.guideEntries).where(eq(schema.guideEntries.userId, jwtUser.id)),
      db.select().from(schema.artbookEntries).where(eq(schema.artbookEntries.userId, jwtUser.id)),
      db.select().from(schema.wishlistItems).where(eq(schema.wishlistItems.userId, jwtUser.id)),
      db.select().from(schema.gamePlaylogs).where(eq(schema.gamePlaylogs.userId, jwtUser.id)),
    ]);

    const overrideMap = new Map(userOverrides.map((o) => [o.gameId, o]));
    const catalogGames = allGames
      .filter((g) => !g.isPrivate || g.createdByUserId === jwtUser.id)
      .map((g) => resolveEffectiveGame(g, overrideMap.get(g.id), locale));

    reply.header('ETag', etag);
    reply.header('Cache-Control', 'no-cache');
    return {
      syncedAt: new Date().toISOString(),
      catalogGames,
      lookups: {
        platforms: platformsList,
        genres: genresList,
        conditions: conditionsList,
        markets: marketsList,
        stores: storesList,
        series: seriesList,
        companies: companiesList,
        developers: developersList,
        nfcFigureTypes: nfcTypesList,
        nfcFigureSeries: nfcSeriesList,
        barcodes: barcodesList,
      },
      collection: {
        games: gameEntriesList.map((e) => ({ ...e, price: e.price ? Number(e.price) : null })),
        platforms: platformEntriesList.map((e) => ({ ...e, price: e.price ? Number(e.price) : null })),
        controllers: controllerEntriesList.map((e) => ({ ...e, price: e.price ? Number(e.price) : null })),
        accessories: accessoryEntriesList.map((e) => ({ ...e, price: e.price ? Number(e.price) : null })),
        emulationConsoles: emulationConsoleEntriesList.map((e) => ({ ...e, price: e.price ? Number(e.price) : null })),
        nfcFigures: nfcFigureEntriesList.map((e) => ({ ...e, price: e.price ? Number(e.price) : null })),
        steelbooks: steelbookEntriesList.map((e) => ({ ...e, price: e.price ? Number(e.price) : null })),
        guides: guideEntriesList.map((e) => ({ ...e, price: e.price ? Number(e.price) : null })),
        artbooks: artbookEntriesList.map((e) => ({ ...e, price: e.price ? Number(e.price) : null })),
        wishlist: wishlistList.map((w) => ({
          ...w,
          targetPrice: w.targetPrice ? Number(w.targetPrice) : null,
        })),
        playlogs: playlogsList.map((p) => ({
          ...p,
          hoursPlayed: p.hoursPlayed !== null ? Number(p.hoursPlayed) : null,
          score: p.score !== null ? Number(p.score) : null,
        })),
      },
    };
  });

  // Push offline queued mutations with clientMutationId idempotency
  app.post('/api/v1/sync/push', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const parsed = SyncPushBatchSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid sync batch', details: parsed.error.flatten() });
    }

    const db = await getDb();
    const appliedIds: string[] = [];

    for (const mutation of parsed.data.mutations) {
      const existing = await db
        .select()
        .from(schema.processedMutations)
        .where(eq(schema.processedMutations.clientMutationId, mutation.clientMutationId));
      if (existing.length > 0) {
        appliedIds.push(mutation.clientMutationId);
        continue;
      }

      if (mutation.action === 'CREATE_GAME_ENTRY') {
        const entryParsed = CreateGameEntrySchema.safeParse(mutation.payload);
        if (entryParsed.success) {
          const d = entryParsed.data;
          await db.insert(schema.gameEntries).values({
            userId: jwtUser.id,
            gameId: d.gameId,
            platformId: d.platformId ?? null,
            purchaseDate: d.purchaseDate ?? null,
            price: d.price !== undefined && d.price !== null ? d.price.toFixed(2) : null,
            storeId: d.storeId ?? null,
            marketId: d.marketId ?? null,
            conditionId: d.conditionId ?? null,
            ownershipType: d.ownershipType ?? 'physical',
            isSpecialEdition: d.isSpecialEdition ?? false,
            isFamilyShared: d.isFamilyShared ?? false,
            barcode: d.barcode ?? null,
            notes: d.notes ?? null,
          });
        }
      } else if (mutation.action === 'CREATE_WISHLIST_ITEM') {
        const wishParsed = CreateWishlistItemSchema.safeParse(mutation.payload);
        if (wishParsed.success) {
          const d = wishParsed.data;
          await db.insert(schema.wishlistItems).values({
            userId: jwtUser.id,
            category: d.category,
            gameId: d.gameId ?? null,
            platformId: d.platformId ?? null,
            marketId: d.marketId ?? null,
            customTitle: d.customTitle ?? null,
            targetPrice: d.targetPrice !== undefined && d.targetPrice !== null ? d.targetPrice.toFixed(2) : null,
            priority: d.priority,
            notes: d.notes ?? null,
          });
        }
      } else if (mutation.action === 'LINK_BARCODE') {
        const p = mutation.payload as {
          barcode?: string;
          gameId?: number;
          platformId?: number;
          marketId?: number;
        };
        if (p.barcode && p.gameId) {
          await db
            .insert(schema.catalogBarcodes)
            .values({
              barcode: String(p.barcode),
              gameId: Number(p.gameId),
              platformId: p.platformId ? Number(p.platformId) : null,
              marketId: p.marketId ? Number(p.marketId) : null,
              createdByUserId: jwtUser.id,
            })
            .onConflictDoNothing();
        }
      }

      await db.insert(schema.processedMutations).values({
        clientMutationId: mutation.clientMutationId,
        userId: jwtUser.id,
        action: mutation.action,
      });
      appliedIds.push(mutation.clientMutationId);
    }

    return {
      processedCount: appliedIds.length,
      appliedIds,
    };
  });
}
