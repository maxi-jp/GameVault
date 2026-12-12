import type { FastifyInstance } from 'fastify';
import { eq, and } from 'drizzle-orm';
import {
  SyncPushBatchSchema,
  CreateGameEntrySchema,
  CreateWishlistItemSchema,
  CreateGamePlaylogSchema,
  UserGameOverrideSchema,
  CreateWantedGameSchema,
  CreateCatalogGameSchema,
  CreateHallOfFameSchema,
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
      wantedGamesList,
      hallOfFameList,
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
      db.select().from(schema.wantedGames).where(eq(schema.wantedGames.userId, jwtUser.id)),
      db.select().from(schema.hallOfFame).where(eq(schema.hallOfFame.userId, jwtUser.id)),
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
        wantedGames: wantedGamesList.map((w) => ({
          ...w,
          maxPrice: w.maxPrice !== null ? Number(w.maxPrice) : null,
        })),
        hallOfFame: hallOfFameList.sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id),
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
    const tempGameIdMap = new Map<number, number>();
    const tempEntryIdMap = new Map<number, number>();
    const tempHofIdMap = new Map<number, number>();
    const tempEntityIdMap = new Map<string, number>();
    const resolveGameId = (rawId: number) => tempGameIdMap.get(rawId) ?? rawId;
    const resolveEntryId = (rawId: number) => tempEntryIdMap.get(rawId) ?? rawId;
    const resolveHofId = (rawId: number) => tempHofIdMap.get(rawId) ?? rawId;
    const resolveEntityId = (
      entityType: string,
      rawId: number | null | undefined
    ): number | null => {
      if (rawId === null || rawId === undefined) return null;
      const num = Number(rawId);
      if (!Number.isFinite(num) || num === 0) return null;
      if (num > 0) return num;
      return tempEntityIdMap.get(`${entityType}:${num}`) ?? null;
    };

    for (const mutation of parsed.data.mutations) {
      const [claimed] = await db
        .insert(schema.processedMutations)
        .values({
          clientMutationId: mutation.clientMutationId,
          userId: jwtUser.id,
          action: mutation.action,
        })
        .onConflictDoNothing()
        .returning();
      if (!claimed) {
        appliedIds.push(mutation.clientMutationId);
        continue;
      }

      try {
        if (mutation.action === 'CREATE_CATALOG_GAME') {
          const catParsed = CreateCatalogGameSchema.safeParse(mutation.payload);
          if (catParsed.success) {
            const d = catParsed.data;
            const [inserted] = await db
              .insert(schema.games)
              .values({
                title: d.title,
                localizedTitles: d.localizedTitles,
                shortCode: d.shortCode ?? null,
                originalPlatformId: resolveEntityId('platforms', d.originalPlatformId),
                genreId: resolveEntityId('genres', d.genreId),
                releaseDateJp: d.releaseDateJp ?? null,
                releaseDateUs: d.releaseDateUs ?? null,
                releaseDateEu: d.releaseDateEu ?? null,
                companyId: resolveEntityId('companies', d.companyId),
                developerId: resolveEntityId('developers', d.developerId),
                seriesId: resolveEntityId('series', d.seriesId),
                coverUrl: d.coverUrl ?? null,
                isPrivate: d.isPrivate ?? false,
                createdByUserId: jwtUser.id,
              })
              .returning({ id: schema.games.id });
            if (inserted && mutation.payload.tempId) {
              tempGameIdMap.set(Number(mutation.payload.tempId), inserted.id);
            }
          }
        } else if (mutation.action === 'CREATE_GAME_ENTRY') {
          const entryParsed = CreateGameEntrySchema.safeParse(mutation.payload);
          if (entryParsed.success) {
            const d = entryParsed.data;
            const resolvedGameId = resolveGameId(d.gameId);
            if (resolvedGameId > 0) {
              const [insertedEntry] = await db
                .insert(schema.gameEntries)
                .values({
                  userId: jwtUser.id,
                  gameId: resolvedGameId,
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
                  imageUrl: d.imageUrl ?? null,
                })
                .returning({ id: schema.gameEntries.id });
              if (insertedEntry && mutation.payload.tempId) {
                tempEntryIdMap.set(Number(mutation.payload.tempId), insertedEntry.id);
              }
            }
          }
      } else if (mutation.action === 'UPDATE_GAME_ENTRY') {
        const entryId = Number(mutation.payload.id);
        const entryParsed = CreateGameEntrySchema.partial().safeParse(mutation.payload);
        if (entryId > 0 && entryParsed.success) {
          const d = entryParsed.data;
          await db
            .update(schema.gameEntries)
            .set({
              ...(d.gameId !== undefined ? { gameId: d.gameId } : {}),
              ...(d.platformId !== undefined ? { platformId: d.platformId } : {}),
              ...(d.purchaseDate !== undefined ? { purchaseDate: d.purchaseDate } : {}),
              ...(d.price !== undefined
                ? { price: d.price !== null ? d.price.toFixed(2) : null }
                : {}),
              ...(d.storeId !== undefined ? { storeId: d.storeId } : {}),
              ...(d.marketId !== undefined ? { marketId: d.marketId } : {}),
              ...(d.conditionId !== undefined ? { conditionId: d.conditionId } : {}),
              ...(d.ownershipType !== undefined ? { ownershipType: d.ownershipType } : {}),
              ...(d.isSpecialEdition !== undefined ? { isSpecialEdition: d.isSpecialEdition } : {}),
              ...(d.isFamilyShared !== undefined ? { isFamilyShared: d.isFamilyShared } : {}),
              ...(d.barcode !== undefined ? { barcode: d.barcode } : {}),
              ...(d.notes !== undefined ? { notes: d.notes } : {}),
              ...(d.imageUrl !== undefined ? { imageUrl: d.imageUrl } : {}),
            })
            .where(
              and(eq(schema.gameEntries.id, entryId), eq(schema.gameEntries.userId, jwtUser.id))
            );
        }
      } else if (mutation.action === 'UPDATE_GAME_OVERRIDE') {
        const gameId = resolveGameId(Number(mutation.payload.gameId));
        const overrideParsed = UserGameOverrideSchema.safeParse(mutation.payload);
        if (gameId > 0 && overrideParsed.success) {
          const d = overrideParsed.data;
          const existingOverride = await db
            .select()
            .from(schema.userGameOverrides)
            .where(
              and(
                eq(schema.userGameOverrides.userId, jwtUser.id),
                eq(schema.userGameOverrides.gameId, gameId)
              )
            );
          if (existingOverride.length > 0) {
            await db
              .update(schema.userGameOverrides)
              .set({
                title: d.title ?? existingOverride[0].title,
                localizedTitles: d.localizedTitles ?? existingOverride[0].localizedTitles,
                shortCode: d.shortCode !== undefined ? d.shortCode : existingOverride[0].shortCode,
                coverUrl: d.coverUrl !== undefined ? d.coverUrl : existingOverride[0].coverUrl,
                originalPlatformId:
                  d.originalPlatformId !== undefined
                    ? resolveEntityId('platforms', d.originalPlatformId)
                    : existingOverride[0].originalPlatformId,
                genreId:
                  d.genreId !== undefined
                    ? resolveEntityId('genres', d.genreId)
                    : existingOverride[0].genreId,
                seriesId:
                  d.seriesId !== undefined
                    ? resolveEntityId('series', d.seriesId)
                    : existingOverride[0].seriesId,
                companyId:
                  d.companyId !== undefined
                    ? resolveEntityId('companies', d.companyId)
                    : existingOverride[0].companyId,
                developerId:
                  d.developerId !== undefined
                    ? resolveEntityId('developers', d.developerId)
                    : existingOverride[0].developerId,
                releaseDateJp:
                  d.releaseDateJp !== undefined
                    ? d.releaseDateJp
                    : existingOverride[0].releaseDateJp,
                releaseDateUs:
                  d.releaseDateUs !== undefined
                    ? d.releaseDateUs
                    : existingOverride[0].releaseDateUs,
                releaseDateEu:
                  d.releaseDateEu !== undefined
                    ? d.releaseDateEu
                    : existingOverride[0].releaseDateEu,
                updatedAt: new Date(),
              })
              .where(eq(schema.userGameOverrides.id, existingOverride[0].id));
          } else {
            await db.insert(schema.userGameOverrides).values({
              userId: jwtUser.id,
              gameId,
              title: d.title ?? null,
              localizedTitles: d.localizedTitles ?? null,
              shortCode: d.shortCode ?? null,
              coverUrl: d.coverUrl ?? null,
              originalPlatformId: resolveEntityId('platforms', d.originalPlatformId),
              genreId: resolveEntityId('genres', d.genreId),
              seriesId: resolveEntityId('series', d.seriesId),
              companyId: resolveEntityId('companies', d.companyId),
              developerId: resolveEntityId('developers', d.developerId),
              releaseDateJp: d.releaseDateJp ?? null,
              releaseDateUs: d.releaseDateUs ?? null,
              releaseDateEu: d.releaseDateEu ?? null,
            });
          }
          if (d.coverUrl !== undefined) {
            await db
              .update(schema.games)
              .set({ coverUrl: d.coverUrl })
              .where(eq(schema.games.id, gameId));
          }
        }
      } else if (mutation.action === 'UPSERT_PLAYLOG') {
        const playlogId = mutation.payload.id ? Number(mutation.payload.id) : 0;
        const playlogParsed = CreateGamePlaylogSchema.safeParse(mutation.payload);
        if (playlogParsed.success) {
          const d = playlogParsed.data;
          const values = {
            gameId: resolveGameId(d.gameId),
            platformId: d.platformId ?? null,
            status: d.status,
            addedDate: d.addedDate ?? null,
            startedDate: d.startedDate ?? null,
            finishedDate: d.finishedDate ?? null,
            hoursPlayed:
              d.hoursPlayed !== undefined && d.hoursPlayed !== null
                ? d.hoursPlayed.toFixed(2)
                : null,
            score: d.score !== undefined && d.score !== null ? d.score.toFixed(1) : null,
            comments: d.comments ?? null,
          };
          if (playlogId > 0) {
            await db
              .update(schema.gamePlaylogs)
              .set({ ...values, updatedAt: new Date() })
              .where(
                and(
                  eq(schema.gamePlaylogs.id, playlogId),
                  eq(schema.gamePlaylogs.userId, jwtUser.id)
                )
              );
          } else {
            await db.insert(schema.gamePlaylogs).values({
              userId: jwtUser.id,
              ...values,
            });
          }
        }
      } else if (mutation.action === 'DELETE_PLAYLOG') {
        const playlogId = Number(mutation.payload.id);
        if (playlogId > 0) {
          await db
            .delete(schema.gamePlaylogs)
            .where(
              and(
                eq(schema.gamePlaylogs.id, playlogId),
                eq(schema.gamePlaylogs.userId, jwtUser.id)
              )
            );
        }
      } else if (mutation.action === 'UPSERT_WANTED_GAME') {
        const wantedId = mutation.payload.id ? Number(mutation.payload.id) : 0;
        const wantedParsed = CreateWantedGameSchema.safeParse(mutation.payload);
        if (wantedParsed.success) {
          const d = wantedParsed.data;
          const values = {
            name: d.name.trim(),
            platformId: d.platformId ?? null,
            maxPrice:
              d.maxPrice !== undefined && d.maxPrice !== null ? d.maxPrice.toFixed(2) : null,
            gameId: d.gameId ? resolveGameId(d.gameId) : null,
            addedDate: d.addedDate ?? null,
          };
          if (wantedId > 0) {
            await db
              .update(schema.wantedGames)
              .set({ ...values, updatedAt: new Date() })
              .where(
                and(eq(schema.wantedGames.id, wantedId), eq(schema.wantedGames.userId, jwtUser.id))
              );
          } else {
            await db.insert(schema.wantedGames).values({
              userId: jwtUser.id,
              ...values,
            });
          }
        }
      } else if (mutation.action === 'REORDER_PLAYLOGS') {
        const orderedIds = Array.isArray(mutation.payload.orderedIds)
          ? (mutation.payload.orderedIds as number[]).map(Number).filter((n) => n > 0)
          : [];
        for (let i = 0; i < orderedIds.length; i++) {
          await db
            .update(schema.gamePlaylogs)
            .set({ sortOrder: i, updatedAt: new Date() })
            .where(
              and(
                eq(schema.gamePlaylogs.id, orderedIds[i]),
                eq(schema.gamePlaylogs.userId, jwtUser.id)
              )
            );
        }
      } else if (mutation.action === 'UPSERT_COLLECTION_ITEM') {
        const category = String(mutation.payload.category ?? '');
        const itemId = mutation.payload.id ? Number(mutation.payload.id) : 0;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const p = (mutation.payload.data ?? {}) as Record<string, any>;
        const priceStr =
          p.price !== undefined && p.price !== null && p.price !== ''
            ? Number(p.price).toFixed(2)
            : null;
        const targetPriceStr =
          p.targetPrice !== undefined && p.targetPrice !== null && p.targetPrice !== ''
            ? Number(p.targetPrice).toFixed(2)
            : priceStr;

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const tableMap: Record<string, any> = {
          platforms: schema.platformEntries,
          controllers: schema.controllerEntries,
          accessories: schema.accessoryEntries,
          'emulation-consoles': schema.emulationConsoleEntries,
          'nfc-figures': schema.nfcFigureEntries,
          steelbooks: schema.steelbookEntries,
          guides: schema.guideEntries,
          artbooks: schema.artbookEntries,
          wishlist: schema.wishlistItems,
        };
        const tbl = tableMap[category];
        if (tbl) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          let row: Record<string, any> = {};
          if (category === 'platforms') {
            row = {
              platformId: p.platformId ? Number(p.platformId) : null,
              purchaseDate: p.purchaseDate || null,
              price: priceStr,
              storeId: p.storeId ? Number(p.storeId) : null,
              conditionId: p.conditionId ? Number(p.conditionId) : null,
              notes: p.notes || null,
              imageUrl: p.imageUrl || null,
            };
          } else if (category === 'controllers') {
            row = {
              platformId: p.platformId ? Number(p.platformId) : null,
              includedWithConsole: Boolean(p.includedWithConsole),
              description: p.description || p.notes || null,
              purchaseDate: p.purchaseDate || null,
              price: priceStr,
              storeId: p.storeId ? Number(p.storeId) : null,
              conditionId: p.conditionId ? Number(p.conditionId) : null,
              imageUrl: p.imageUrl || null,
            };
          } else if (category === 'accessories') {
            row = {
              platformId: p.platformId ? Number(p.platformId) : null,
              includedWithConsole: Boolean(p.includedWithConsole),
              description: p.description || p.name || null,
              purchaseDate: p.purchaseDate || null,
              price: priceStr,
              storeId: p.storeId ? Number(p.storeId) : null,
              conditionId: p.conditionId ? Number(p.conditionId) : null,
              details: p.details || p.notes || null,
              imageUrl: p.imageUrl || null,
            };
          } else if (category === 'emulation-consoles') {
            row = {
              name: String(p.name || 'Item'),
              purchaseDate: p.purchaseDate || null,
              price: priceStr,
              storeId: p.storeId ? Number(p.storeId) : null,
              imageUrl: p.imageUrl || null,
            };
          } else if (category === 'nfc-figures') {
            row = {
              typeId: p.typeId ? Number(p.typeId) : null,
              seriesId: p.seriesId ? Number(p.seriesId) : null,
              gameId: p.gameId ? (resolveGameId(Number(p.gameId)) > 0 ? resolveGameId(Number(p.gameId)) : null) : null,
              name: String(p.name || 'Figure'),
              purchaseDate: p.purchaseDate || null,
              price: priceStr,
              storeId: p.storeId ? Number(p.storeId) : null,
              isFamilyShared: Boolean(p.isFamilyShared),
              details: p.details || p.notes || null,
              imageUrl: p.imageUrl || null,
            };
          } else if (category === 'steelbooks') {
            row = {
              gameId: p.gameId ? (resolveGameId(Number(p.gameId)) > 0 ? resolveGameId(Number(p.gameId)) : null) : null,
              platformId: p.platformId ? Number(p.platformId) : null,
              purchaseDate: p.purchaseDate || null,
              price: priceStr,
              storeId: p.storeId ? Number(p.storeId) : null,
              includedWithGame: Boolean(p.includedWithGame),
              details: p.details || p.notes || null,
              imageUrl: p.imageUrl || null,
            };
          } else if (category === 'guides') {
            row = {
              gameId: p.gameId ? (resolveGameId(Number(p.gameId)) > 0 ? resolveGameId(Number(p.gameId)) : null) : null,
              languageRaw: p.languageRaw || null,
              purchaseDate: p.purchaseDate || null,
              price: priceStr,
              storeId: p.storeId ? Number(p.storeId) : null,
              details: p.details || p.notes || null,
              imageUrl: p.imageUrl || null,
            };
          } else if (category === 'artbooks') {
            row = {
              title: String(p.title || p.name || 'Artbook'),
              gameId: p.gameId ? (resolveGameId(Number(p.gameId)) > 0 ? resolveGameId(Number(p.gameId)) : null) : null,
              purchaseDate: p.purchaseDate || null,
              price: priceStr,
              storeId: p.storeId ? Number(p.storeId) : null,
              details: p.details || p.notes || null,
              imageUrl: p.imageUrl || null,
            };
          } else if (category === 'wishlist') {
            row = {
              category: 'games',
              gameId: p.gameId ? (resolveGameId(Number(p.gameId)) > 0 ? resolveGameId(Number(p.gameId)) : null) : null,
              platformId: p.platformId ? Number(p.platformId) : null,
              marketId: p.marketId ? Number(p.marketId) : null,
              customTitle: p.name || null,
              targetPrice: targetPriceStr,
              priority: 3,
              notes: p.notes || null,
              imageUrl: p.imageUrl || null,
            };
          }

          if (itemId > 0) {
            await db
              .update(tbl)
              .set(row)
              .where(and(eq(tbl.id, itemId), eq(tbl.userId, jwtUser.id)));
          } else {
            await db.insert(tbl).values({ userId: jwtUser.id, ...row });
          }
        }
      } else if (mutation.action === 'UPSERT_CATALOG_ENTITY') {
        const entityType = String(mutation.payload.entityType ?? '');
        const entityId = mutation.payload.id ? Number(mutation.payload.id) : 0;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const p = (mutation.payload.data ?? {}) as Record<string, any>;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const catTableMap: Record<string, any> = {
          platforms: schema.platforms,
          stores: schema.stores,
          nfcTypes: schema.nfcFigureTypes,
          nfcSeries: schema.nfcFigureSeries,
          series: schema.series,
          companies: schema.companies,
          developers: schema.developers,
          genres: schema.genres,
        };
        const tbl = catTableMap[entityType];
        if (tbl) {
          const resolvedData = { ...p };
          if ('companyId' in resolvedData) {
            resolvedData.companyId = resolveEntityId('companies', resolvedData.companyId);
          }
          if ('developerId' in resolvedData) {
            resolvedData.developerId = resolveEntityId('developers', resolvedData.developerId);
          }
          if ('typeId' in resolvedData) {
            resolvedData.typeId = resolveEntityId('nfcTypes', resolvedData.typeId);
          }
          if (entityId > 0) {
            await db.update(tbl).set(resolvedData).where(eq(tbl.id, entityId));
          } else {
            const [inserted] = await db
              .insert(tbl)
              .values(resolvedData)
              .returning({ id: tbl.id });
            if (inserted && mutation.payload.tempId) {
              tempEntityIdMap.set(
                `${entityType}:${Number(mutation.payload.tempId)}`,
                inserted.id
              );
            }
          }
        }
      } else if (mutation.action === 'DELETE_WANTED_GAME') {
        const wantedId = Number(mutation.payload.id);
        if (wantedId > 0) {
          await db
            .delete(schema.wantedGames)
            .where(
              and(eq(schema.wantedGames.id, wantedId), eq(schema.wantedGames.userId, jwtUser.id))
            );
        }
      } else if (mutation.action === 'CREATE_WISHLIST_ITEM') {
        const wishParsed = CreateWishlistItemSchema.safeParse(mutation.payload);
        if (wishParsed.success) {
          const d = wishParsed.data;
          await db.insert(schema.wishlistItems).values({
            userId: jwtUser.id,
            category: d.category,
            gameId: d.gameId ? resolveGameId(d.gameId) : null,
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
          const resolvedBarcodeGameId = resolveGameId(Number(p.gameId));
          if (resolvedBarcodeGameId > 0) {
            await db
              .insert(schema.catalogBarcodes)
              .values({
                barcode: String(p.barcode),
                gameId: resolvedBarcodeGameId,
                platformId: p.platformId ? Number(p.platformId) : null,
                marketId: p.marketId ? Number(p.marketId) : null,
                createdByUserId: jwtUser.id,
              })
              .onConflictDoNothing();
          }
        }
      } else if (mutation.action === 'DELETE_COLLECTION_ITEM') {
        const category = String(mutation.payload.category ?? '');
        const itemId = Number(mutation.payload.id);
        if (itemId > 0) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const delTableMap: Record<string, any> = {
            games: schema.gameEntries,
            platforms: schema.platformEntries,
            controllers: schema.controllerEntries,
            accessories: schema.accessoryEntries,
            'emulation-consoles': schema.emulationConsoleEntries,
            'nfc-figures': schema.nfcFigureEntries,
            steelbooks: schema.steelbookEntries,
            guides: schema.guideEntries,
            artbooks: schema.artbookEntries,
            wishlist: schema.wishlistItems,
          };
          const tbl = delTableMap[category];
          if (tbl) {
            await db
              .delete(tbl)
              .where(and(eq(tbl.id, itemId), eq(tbl.userId, jwtUser.id)));
          }
        }
      } else if (mutation.action === 'DELETE_CATALOG_GAME') {
        const gameId = resolveGameId(Number(mutation.payload.id));
        if (gameId > 0) {
          await db.delete(schema.games).where(eq(schema.games.id, gameId));
        }
      } else if (mutation.action === 'DELETE_CATALOG_ENTITY') {
        const entityType = String(mutation.payload.entityType ?? '');
        const entityId = Number(mutation.payload.id);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const delCatMap: Record<string, any> = {
          platforms: schema.platforms,
          stores: schema.stores,
          nfcTypes: schema.nfcFigureTypes,
          nfcSeries: schema.nfcFigureSeries,
          series: schema.series,
          companies: schema.companies,
          developers: schema.developers,
          genres: schema.genres,
        };
        const tbl = delCatMap[entityType];
        if (tbl && entityId > 0) {
          await db.delete(tbl).where(eq(tbl.id, entityId));
        }
      } else if (mutation.action === 'UPSERT_HALL_OF_FAME') {
        const rawHofId = mutation.payload.id ? Number(mutation.payload.id) : 0;
        const hofId = rawHofId !== 0 ? resolveHofId(rawHofId) : 0;
        const hofParsed = CreateHallOfFameSchema.safeParse(mutation.payload);
        if (hofParsed.success) {
          const d = hofParsed.data;
          const resolvedEntryId = resolveEntryId(d.gameEntryId);
          if (resolvedEntryId > 0) {
            const reason = d.reason?.trim() || null;
            if (hofId > 0) {
              await db
                .update(schema.hallOfFame)
                .set({
                  gameEntryId: resolvedEntryId,
                  reason,
                  updatedAt: new Date(),
                })
                .where(
                  and(eq(schema.hallOfFame.id, hofId), eq(schema.hallOfFame.userId, jwtUser.id))
                );
            } else {
              const existing = await db
                .select()
                .from(schema.hallOfFame)
                .where(
                  and(
                    eq(schema.hallOfFame.userId, jwtUser.id),
                    eq(schema.hallOfFame.gameEntryId, resolvedEntryId)
                  )
                );
              if (existing.length > 0) {
                await db
                  .update(schema.hallOfFame)
                  .set({
                    reason,
                    updatedAt: new Date(),
                  })
                  .where(eq(schema.hallOfFame.id, existing[0].id));
                if (rawHofId < 0) tempHofIdMap.set(rawHofId, existing[0].id);
              } else {
                const allRows = await db
                  .select({ sortOrder: schema.hallOfFame.sortOrder })
                  .from(schema.hallOfFame)
                  .where(eq(schema.hallOfFame.userId, jwtUser.id));
                const maxOrder = allRows.reduce((max, r) => Math.max(max, r.sortOrder), -1);
                const [insertedHof] = await db
                  .insert(schema.hallOfFame)
                  .values({
                    userId: jwtUser.id,
                    gameEntryId: resolvedEntryId,
                    reason,
                    sortOrder: maxOrder + 1,
                  })
                  .returning({ id: schema.hallOfFame.id });
                if (insertedHof && rawHofId < 0) {
                  tempHofIdMap.set(rawHofId, insertedHof.id);
                }
              }
            }
          }
        }
      } else if (mutation.action === 'DELETE_HALL_OF_FAME') {
        const hofId = resolveHofId(Number(mutation.payload.id));
        if (hofId > 0) {
          await db
            .delete(schema.hallOfFame)
            .where(
              and(eq(schema.hallOfFame.id, hofId), eq(schema.hallOfFame.userId, jwtUser.id))
            );
        }
      } else if (mutation.action === 'REORDER_HALL_OF_FAME') {
        const orderedIds = Array.isArray(mutation.payload.orderedIds)
          ? (mutation.payload.orderedIds as number[])
              .map((id) => resolveHofId(Number(id)))
              .filter((n) => n > 0)
          : [];
        for (let i = 0; i < orderedIds.length; i++) {
          await db
            .update(schema.hallOfFame)
            .set({ sortOrder: i, updatedAt: new Date() })
            .where(
              and(
                eq(schema.hallOfFame.id, orderedIds[i]),
                eq(schema.hallOfFame.userId, jwtUser.id)
              )
            );
        }
      }
      } catch (err) {
        console.error(
          'Offline sync mutation skipped due to error:',
          mutation.clientMutationId,
          mutation.action,
          err
        );
      }

      appliedIds.push(mutation.clientMutationId);
    }

    return {
      processedCount: appliedIds.length,
      appliedIds,
    };
  });
}
