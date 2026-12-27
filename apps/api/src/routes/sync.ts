import zlib from 'node:zlib';
import type { FastifyInstance } from 'fastify';
import { eq, and, sql } from 'drizzle-orm';
import {
  SyncPushBatchSchema,
  CreateGameEntrySchema,
  CreateGamePlaylogSchema,
  UserGameOverrideSchema,
  CreateWantedGameSchema,
  CreateStashGameSchema,
  CreateCatalogGameSchema,
  CreateHallOfFameSchema,
  CatalogEntitySchemas,
  type CatalogEntityType,
} from '@videogames-db/shared';
import { getDb, getDataVersion, bumpDataVersion } from '../db/client.js';
import * as schema from '../db/schema.js';
import { authenticateOrDefault } from './auth.js';
import { resolveEffectiveGame } from './catalog.js';
import { saveUploadedImageDataUrl } from './metadata.js';

async function normalizeSyncedImageUrl(url?: string | null): Promise<string | null> {
  if (!url) return null;
  const trimmed = String(url).trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('data:image/')) {
    return (await saveUploadedImageDataUrl(trimmed)) ?? trimmed;
  }
  return trimmed;
}

const snapshotCache = new Map<
  string,
  { version: number; etag: string; json: Buffer; gzip: Buffer }
>();

export async function registerSyncRoutes(app: FastifyInstance) {
  // Download complete collection & catalog snapshot for IndexedDB offline mode
  app.get('/api/v1/sync/snapshot', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const query = request.query as { locale?: string };
    const locale: 'es' | 'en' = query.locale === 'en' ? 'en' : 'es';
    const currentVersion = getDataVersion();
    const etag = `"snap-${jwtUser.id}-${locale}-${currentVersion}"`;
    if (request.headers['if-none-match'] === etag) {
      return reply.status(304).send();
    }

    const cacheKey = `${jwtUser.id}:${locale}`;
    const acceptEncoding = String(request.headers['accept-encoding'] ?? '');
    const supportsGzip = acceptEncoding.includes('gzip');

    let cached = snapshotCache.get(cacheKey);
    if (!cached || cached.version !== currentVersion) {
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
        playlogsList,
        wantedGamesList,
        stashGamesList,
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
        db.select().from(schema.gamePlaylogs).where(eq(schema.gamePlaylogs.userId, jwtUser.id)),
        db.select().from(schema.wantedGames).where(eq(schema.wantedGames.userId, jwtUser.id)),
        db.select().from(schema.stashGames).where(eq(schema.stashGames.userId, jwtUser.id)),
        db.select().from(schema.hallOfFame).where(eq(schema.hallOfFame.userId, jwtUser.id)),
      ]);

      const overrideMap = new Map(userOverrides.map((o) => [o.gameId, o]));
      const catalogGames = allGames
        .filter((g) => !g.isPrivate || g.createdByUserId === jwtUser.id)
        .map((g) => resolveEffectiveGame(g, overrideMap.get(g.id), locale));

      const payload = {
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
          playlogs: playlogsList.map((p) => ({
            ...p,
            hoursPlayed: p.hoursPlayed !== null ? Number(p.hoursPlayed) : null,
            score: p.score !== null ? Number(p.score) : null,
          })),
          wantedGames: wantedGamesList.map((w) => ({
            ...w,
            maxPrice: w.maxPrice !== null ? Number(w.maxPrice) : null,
          })),
          stashGames: stashGamesList,
          hallOfFame: hallOfFameList.sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id),
        },
      };

      const jsonBuf = Buffer.from(JSON.stringify(payload), 'utf8');
      const gzipBuf = zlib.gzipSync(jsonBuf);
      cached = { version: currentVersion, etag, json: jsonBuf, gzip: gzipBuf };
      snapshotCache.set(cacheKey, cached);
    }

    reply.header('ETag', cached.etag);
    reply.header('Cache-Control', 'no-cache');
    reply.header('Vary', 'Accept-Encoding');
    reply.header('Content-Type', 'application/json; charset=utf-8');
    if (supportsGzip) {
      reply.header('Content-Encoding', 'gzip');
      return reply.send(cached.gzip);
    }
    return reply.send(cached.json);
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
    const failed: Array<{ clientMutationId: string; action: string; error: string }> = [];
    const tempGameIdMap = new Map<number, number>();
    const tempEntryIdMap = new Map<number, number>();
    const tempHofIdMap = new Map<number, number>();
    const tempPlaylogIdMap = new Map<number, number>();
    const tempWantedIdMap = new Map<number, number>();
    const tempStashIdMap = new Map<number, number>();
    const tempCollectionItemIdMap = new Map<string, number>();
    const tempEntityIdMap = new Map<string, number>();
    const resolveGameId = (rawId: number) => tempGameIdMap.get(rawId) ?? rawId;
    const resolveEntryId = (rawId: number) => tempEntryIdMap.get(rawId) ?? rawId;
    const resolveHofId = (rawId: number) => tempHofIdMap.get(rawId) ?? rawId;
    const resolvePlaylogId = (rawId: number) => tempPlaylogIdMap.get(rawId) ?? rawId;
    const resolveWantedId = (rawId: number) => tempWantedIdMap.get(rawId) ?? rawId;
    const resolveStashId = (rawId: number) => tempStashIdMap.get(rawId) ?? rawId;
    const resolveCollectionItemId = (category: string, rawId: number) =>
      rawId > 0 ? rawId : (tempCollectionItemIdMap.get(`${category}:${rawId}`) ?? 0);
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
    const assertNoNegativeIds = (action: string, record: Record<string, unknown>) => {
      for (const [key, val] of Object.entries(record)) {
        if (key.endsWith('Id') && typeof val === 'number' && val < 0) {
          throw new Error(`Unresolved negative foreign key "${key}"=${val} in ${action}`);
        }
      }
    };

    for (const mutation of parsed.data.mutations) {
      try {
        await db.transaction(async (db) => {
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
            return;
          }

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
                  platformId: resolveEntityId('platforms', d.platformId),
                  purchaseDate: d.purchaseDate ?? null,
                  price: d.price !== undefined && d.price !== null ? d.price.toFixed(2) : null,
                  storeId: resolveEntityId('stores', d.storeId),
                  marketId: d.marketId ?? null,
                  conditionId: d.conditionId ?? null,
                  ownershipType: d.ownershipType ?? 'physical',
                  isSpecialEdition: d.isSpecialEdition ?? false,
                  isFamilyShared: d.isFamilyShared ?? false,
                  barcode: d.barcode ?? null,
                  notes: d.notes ?? null,
                  imageUrl: await normalizeSyncedImageUrl(d.imageUrl),
                })
                .returning({ id: schema.gameEntries.id });
              if (insertedEntry && mutation.payload.tempId) {
                tempEntryIdMap.set(Number(mutation.payload.tempId), insertedEntry.id);
              }
            }
          }
      } else if (mutation.action === 'UPDATE_GAME_ENTRY') {
        const entryId = resolveEntryId(Number(mutation.payload.id));
        const entryParsed = CreateGameEntrySchema.partial().safeParse(mutation.payload);
        if (entryId > 0 && entryParsed.success) {
          const d = entryParsed.data;
          const resolvedGameId = d.gameId !== undefined ? resolveGameId(d.gameId) : undefined;
          await db
            .update(schema.gameEntries)
            .set({
              ...(resolvedGameId !== undefined && resolvedGameId > 0
                ? { gameId: resolvedGameId }
                : {}),
              ...(d.platformId !== undefined
                ? { platformId: resolveEntityId('platforms', d.platformId) }
                : {}),
              ...(d.purchaseDate !== undefined ? { purchaseDate: d.purchaseDate } : {}),
              ...(d.price !== undefined
                ? { price: d.price !== null ? d.price.toFixed(2) : null }
                : {}),
              ...(d.storeId !== undefined
                ? { storeId: resolveEntityId('stores', d.storeId) }
                : {}),
              ...(d.marketId !== undefined ? { marketId: d.marketId } : {}),
              ...(d.conditionId !== undefined ? { conditionId: d.conditionId } : {}),
              ...(d.ownershipType !== undefined ? { ownershipType: d.ownershipType } : {}),
              ...(d.isSpecialEdition !== undefined ? { isSpecialEdition: d.isSpecialEdition } : {}),
              ...(d.isFamilyShared !== undefined ? { isFamilyShared: d.isFamilyShared } : {}),
              ...(d.barcode !== undefined ? { barcode: d.barcode } : {}),
              ...(d.notes !== undefined ? { notes: d.notes } : {}),
              ...(d.imageUrl !== undefined
                ? { imageUrl: await normalizeSyncedImageUrl(d.imageUrl) }
                : {}),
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
        const rawPlaylogId = mutation.payload.id ? Number(mutation.payload.id) : 0;
        const playlogId = rawPlaylogId !== 0 ? resolvePlaylogId(rawPlaylogId) : 0;
        if (rawPlaylogId < 0 && !mutation.payload.tempId && playlogId <= 0) {
          throw new Error(`Unresolved negative playlog id=${rawPlaylogId} in UPSERT_PLAYLOG`);
        }
        const playlogParsed = CreateGamePlaylogSchema.safeParse(mutation.payload);
        if (playlogParsed.success) {
          const d = playlogParsed.data;
          const resolvedGameId = resolveGameId(d.gameId);
          if (resolvedGameId > 0) {
            const values = {
              gameId: resolvedGameId,
              platformId: resolveEntityId('platforms', d.platformId),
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
            assertNoNegativeIds(mutation.action, values);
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
              const [insertedPlaylog] = await db
                .insert(schema.gamePlaylogs)
                .values({
                  userId: jwtUser.id,
                  ...values,
                })
                .returning({ id: schema.gamePlaylogs.id });
              const tempKey = mutation.payload.tempId
                ? Number(mutation.payload.tempId)
                : rawPlaylogId < 0
                  ? rawPlaylogId
                  : 0;
              if (insertedPlaylog && tempKey < 0) {
                tempPlaylogIdMap.set(tempKey, insertedPlaylog.id);
              }
            }
          }
        }
      } else if (mutation.action === 'DELETE_PLAYLOG') {
        const playlogId = resolvePlaylogId(Number(mutation.payload.id));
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
        const rawWantedId = mutation.payload.id ? Number(mutation.payload.id) : 0;
        const wantedId = rawWantedId !== 0 ? resolveWantedId(rawWantedId) : 0;
        if (rawWantedId < 0 && !mutation.payload.tempId && wantedId <= 0) {
          throw new Error(`Unresolved negative wantedGame id=${rawWantedId} in UPSERT_WANTED_GAME`);
        }
        const wantedParsed = CreateWantedGameSchema.safeParse(mutation.payload);
        if (wantedParsed.success) {
          const d = wantedParsed.data;
          const resolvedGameId = d.gameId ? resolveGameId(d.gameId) : null;
          const resolvedPurchasedEntryId = d.purchasedGameEntryId
            ? resolveEntryId(d.purchasedGameEntryId)
            : null;
          const values = {
            name: d.name.trim(),
            platformId: resolveEntityId('platforms', d.platformId),
            maxPrice:
              d.maxPrice !== undefined && d.maxPrice !== null ? d.maxPrice.toFixed(2) : null,
            gameId: resolvedGameId && resolvedGameId > 0 ? resolvedGameId : null,
            purchasedGameEntryId:
              resolvedPurchasedEntryId && resolvedPurchasedEntryId > 0
                ? resolvedPurchasedEntryId
                : null,
            addedDate: d.addedDate ?? null,
          };
          assertNoNegativeIds(mutation.action, values);
          if (wantedId > 0) {
            await db
              .update(schema.wantedGames)
              .set({ ...values, updatedAt: new Date() })
              .where(
                and(eq(schema.wantedGames.id, wantedId), eq(schema.wantedGames.userId, jwtUser.id))
              );
          } else {
            const [insertedWanted] = await db
              .insert(schema.wantedGames)
              .values({
                userId: jwtUser.id,
                ...values,
              })
              .returning({ id: schema.wantedGames.id });
            const tempKey = mutation.payload.tempId
              ? Number(mutation.payload.tempId)
              : rawWantedId < 0
                ? rawWantedId
                : 0;
            if (insertedWanted && tempKey < 0) {
              tempWantedIdMap.set(tempKey, insertedWanted.id);
            }
          }
        }
      } else if (mutation.action === 'UPSERT_STASH_GAME') {
        const rawStashId = mutation.payload.id ? Number(mutation.payload.id) : 0;
        const stashId = rawStashId !== 0 ? resolveStashId(rawStashId) : 0;
        if (rawStashId < 0 && !mutation.payload.tempId && stashId <= 0) {
          throw new Error(`Unresolved negative stashGame id=${rawStashId} in UPSERT_STASH_GAME`);
        }
        const stashParsed = CreateStashGameSchema.safeParse(mutation.payload);
        if (stashParsed.success) {
          const d = stashParsed.data;
          const values = {
            title: d.title.trim(),
            storeId: resolveEntityId('stores', d.storeId),
            platformId: resolveEntityId('platforms', d.platformId),
            externalAppId: d.externalAppId ?? null,
            notes: d.notes?.trim() || null,
            addedDate: d.addedDate ?? null,
          };
          assertNoNegativeIds(mutation.action, values);
          if (stashId > 0) {
            await db
              .update(schema.stashGames)
              .set({ ...values, updatedAt: new Date() })
              .where(
                and(eq(schema.stashGames.id, stashId), eq(schema.stashGames.userId, jwtUser.id))
              );
          } else {
            const [insertedStash] = await db
              .insert(schema.stashGames)
              .values({
                userId: jwtUser.id,
                ...values,
              })
              .returning({ id: schema.stashGames.id });
            const tempKey = mutation.payload.tempId
              ? Number(mutation.payload.tempId)
              : rawStashId < 0
                ? rawStashId
                : 0;
            if (insertedStash && tempKey < 0) {
              tempStashIdMap.set(tempKey, insertedStash.id);
            }
          }
        }
      } else if (mutation.action === 'DELETE_STASH_GAME') {
        const stashId = resolveStashId(Number(mutation.payload.id));
        if (stashId > 0) {
          await db
            .delete(schema.stashGames)
            .where(
              and(eq(schema.stashGames.id, stashId), eq(schema.stashGames.userId, jwtUser.id))
            );
        }
      } else if (mutation.action === 'REORDER_PLAYLOGS') {
        const orderedIds = Array.isArray(mutation.payload.orderedIds)
          ? (mutation.payload.orderedIds as number[])
              .map((id) => resolvePlaylogId(Number(id)))
              .filter((n) => n > 0)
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
        const rawItemId = mutation.payload.id ? Number(mutation.payload.id) : 0;
        const itemId = rawItemId !== 0 ? resolveCollectionItemId(category, rawItemId) : 0;
        if (rawItemId < 0 && !mutation.payload.tempId && itemId <= 0) {
          throw new Error(
            `Unresolved negative collection item id=${rawItemId} for ${category} in UPSERT_COLLECTION_ITEM`
          );
        }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const p = (mutation.payload.data ?? {}) as Record<string, any>;
        const priceStr =
          p.price !== undefined && p.price !== null && p.price !== ''
            ? Number(p.price).toFixed(2)
            : null;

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
        };
        const tbl = tableMap[category];
        if (tbl) {
          const resolvedItemImageUrl = await normalizeSyncedImageUrl(p.imageUrl);
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          let row: Record<string, any> = {};
          if (category === 'platforms') {
            row = {
              platformId: resolveEntityId('platforms', p.platformId),
              purchaseDate: p.purchaseDate || null,
              price: priceStr,
              storeId: resolveEntityId('stores', p.storeId),
              conditionId: p.conditionId ? Number(p.conditionId) : null,
              notes: p.notes || null,
              imageUrl: resolvedItemImageUrl,
            };
          } else if (category === 'controllers') {
            row = {
              platformId: resolveEntityId('platforms', p.platformId),
              includedWithConsole: Boolean(p.includedWithConsole),
              description: p.description || p.notes || null,
              purchaseDate: p.purchaseDate || null,
              price: priceStr,
              storeId: resolveEntityId('stores', p.storeId),
              conditionId: p.conditionId ? Number(p.conditionId) : null,
              imageUrl: resolvedItemImageUrl,
            };
          } else if (category === 'accessories') {
            row = {
              platformId: resolveEntityId('platforms', p.platformId),
              includedWithConsole: Boolean(p.includedWithConsole),
              description: p.description || p.name || null,
              purchaseDate: p.purchaseDate || null,
              price: priceStr,
              storeId: resolveEntityId('stores', p.storeId),
              conditionId: p.conditionId ? Number(p.conditionId) : null,
              details: p.details || p.notes || null,
              imageUrl: resolvedItemImageUrl,
            };
          } else if (category === 'emulation-consoles') {
            row = {
              name: String(p.name || 'Item'),
              purchaseDate: p.purchaseDate || null,
              price: priceStr,
              storeId: resolveEntityId('stores', p.storeId),
              imageUrl: resolvedItemImageUrl,
            };
          } else if (category === 'nfc-figures') {
            row = {
              typeId: resolveEntityId('nfcTypes', p.typeId),
              seriesId: resolveEntityId('nfcSeries', p.seriesId),
              gameId: p.gameId ? (resolveGameId(Number(p.gameId)) > 0 ? resolveGameId(Number(p.gameId)) : null) : null,
              name: String(p.name || 'Figure'),
              purchaseDate: p.purchaseDate || null,
              price: priceStr,
              storeId: resolveEntityId('stores', p.storeId),
              isFamilyShared: Boolean(p.isFamilyShared),
              details: p.details || p.notes || null,
              imageUrl: resolvedItemImageUrl,
            };
          } else if (category === 'steelbooks') {
            row = {
              gameId: p.gameId ? (resolveGameId(Number(p.gameId)) > 0 ? resolveGameId(Number(p.gameId)) : null) : null,
              platformId: resolveEntityId('platforms', p.platformId),
              purchaseDate: p.purchaseDate || null,
              price: priceStr,
              storeId: resolveEntityId('stores', p.storeId),
              includedWithGame: Boolean(p.includedWithGame),
              details: p.details || p.notes || null,
              imageUrl: resolvedItemImageUrl,
            };
          } else if (category === 'guides') {
            row = {
              gameId: p.gameId ? (resolveGameId(Number(p.gameId)) > 0 ? resolveGameId(Number(p.gameId)) : null) : null,
              languageRaw: p.languageRaw || null,
              purchaseDate: p.purchaseDate || null,
              price: priceStr,
              storeId: resolveEntityId('stores', p.storeId),
              details: p.details || p.notes || null,
              imageUrl: resolvedItemImageUrl,
            };
          } else if (category === 'artbooks') {
            row = {
              title: String(p.title || p.name || 'Artbook'),
              gameId: p.gameId ? (resolveGameId(Number(p.gameId)) > 0 ? resolveGameId(Number(p.gameId)) : null) : null,
              purchaseDate: p.purchaseDate || null,
              price: priceStr,
              storeId: resolveEntityId('stores', p.storeId),
              details: p.details || p.notes || null,
              imageUrl: resolvedItemImageUrl,
            };
          }

          assertNoNegativeIds(mutation.action, row);
          if (itemId > 0) {
            await db
              .update(tbl)
              .set(row)
              .where(and(eq(tbl.id, itemId), eq(tbl.userId, jwtUser.id)));
          } else {
            const [insertedCol] = await db
              .insert(tbl)
              .values({ userId: jwtUser.id, ...row })
              .returning({ id: tbl.id });
            const tempKey = mutation.payload.tempId
              ? Number(mutation.payload.tempId)
              : rawItemId < 0
                ? rawItemId
                : 0;
            if (insertedCol && tempKey < 0) {
              tempCollectionItemIdMap.set(`${category}:${tempKey}`, insertedCol.id);
            }
          }
        }
      } else if (mutation.action === 'UPSERT_CATALOG_ENTITY') {
        const entityType = String(mutation.payload.entityType ?? '') as CatalogEntityType;
        const rawEntityId = mutation.payload.id ? Number(mutation.payload.id) : 0;
        const entityId =
          rawEntityId > 0
            ? rawEntityId
            : (resolveEntityId(entityType, rawEntityId) ?? 0);
        if (rawEntityId < 0 && !mutation.payload.tempId && entityId <= 0) {
          throw new Error(
            `Unresolved negative catalog entity id=${rawEntityId} for ${entityType} in UPSERT_CATALOG_ENTITY`
          );
        }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const catTableMap: Record<CatalogEntityType, any> = {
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
        const entitySchema = CatalogEntitySchemas[entityType];
        if (!tbl || !entitySchema) {
          throw new Error(`Unsupported catalog entityType "${entityType}"`);
        }

        const rawPayload = (mutation.payload.data ?? {}) as Record<string, unknown>;
        const validator = entityId > 0 ? entitySchema.partial() : entitySchema;
        const parsedEntity = validator.safeParse(rawPayload);
        if (!parsedEntity.success) {
          throw new Error(
            `Invalid ${entityType} payload: ${parsedEntity.error.issues
              .map((i) => `${i.path.join('.') || 'root'}: ${i.message}`)
              .join('; ')}`
          );
        }

        const resolvedData: Record<string, unknown> = { ...parsedEntity.data };
        if ('companyId' in resolvedData) {
          resolvedData.companyId = resolveEntityId(
            'companies',
            resolvedData.companyId as number | null | undefined
          );
        }
        if ('developerId' in resolvedData) {
          resolvedData.developerId = resolveEntityId(
            'developers',
            resolvedData.developerId as number | null | undefined
          );
        }
        if ('typeId' in resolvedData) {
          resolvedData.typeId = resolveEntityId(
            'nfcTypes',
            resolvedData.typeId as number | null | undefined
          );
        }
        assertNoNegativeIds(mutation.action, resolvedData);
        if (entityId > 0) {
          if (Object.keys(resolvedData).length > 0) {
            await db.update(tbl).set(resolvedData).where(eq(tbl.id, entityId));
          }
        } else {
          const [inserted] = await db
            .insert(tbl)
            .values(resolvedData)
            .returning({ id: tbl.id });
          const tempKey = mutation.payload.tempId
            ? Number(mutation.payload.tempId)
            : rawEntityId < 0
              ? rawEntityId
              : 0;
          if (inserted && tempKey < 0) {
            tempEntityIdMap.set(`${entityType}:${tempKey}`, inserted.id);
          }
        }
      } else if (mutation.action === 'DELETE_WANTED_GAME') {
        const wantedId = resolveWantedId(Number(mutation.payload.id));
        if (wantedId > 0) {
          await db
            .delete(schema.wantedGames)
            .where(
              and(eq(schema.wantedGames.id, wantedId), eq(schema.wantedGames.userId, jwtUser.id))
            );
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
            const barcodeRow = {
              barcode: String(p.barcode),
              gameId: resolvedBarcodeGameId,
              platformId: resolveEntityId('platforms', p.platformId),
              marketId: p.marketId ? Number(p.marketId) : null,
              createdByUserId: jwtUser.id,
            };
            assertNoNegativeIds(mutation.action, barcodeRow);
            await db
              .insert(schema.catalogBarcodes)
              .values(barcodeRow)
              .onConflictDoUpdate({
                target: schema.catalogBarcodes.barcode,
                set: {
                  gameId: barcodeRow.gameId,
                  platformId: barcodeRow.platformId,
                  marketId: barcodeRow.marketId,
                },
              });
          }
        }
      } else if (mutation.action === 'DELETE_BARCODE') {
        const cleanCode = String(mutation.payload.barcode ?? '').trim();
        if (cleanCode) {
          await db
            .delete(schema.catalogBarcodes)
            .where(eq(schema.catalogBarcodes.barcode, cleanCode));
        }
      } else if (mutation.action === 'DELETE_COLLECTION_ITEM') {
        const category = String(mutation.payload.category ?? '');
        const rawItemId = Number(mutation.payload.id);
        const itemId =
          category === 'games'
            ? resolveEntryId(rawItemId)
            : resolveCollectionItemId(category, rawItemId);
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
        const entityId = resolveEntityId(entityType, Number(mutation.payload.id)) ?? 0;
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
        if (rawHofId < 0 && !mutation.payload.tempId && hofId <= 0) {
          throw new Error(`Unresolved negative hallOfFame id=${rawHofId} in UPSERT_HALL_OF_FAME`);
        }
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
        });
        appliedIds.push(mutation.clientMutationId);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(
          'Offline sync mutation failed (rolled back):',
          mutation.clientMutationId,
          mutation.action,
          err
        );
        failed.push({
          clientMutationId: mutation.clientMutationId,
          action: mutation.action,
          error: message,
        });
      }
    }

    if (appliedIds.length > 0) {
      bumpDataVersion();
    }

    return {
      processedCount: appliedIds.length,
      appliedIds,
      failedCount: failed.length,
      failed,
    };
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const resetSeq = async (tx: any, tableName: string) => {
    await tx.execute(
      sql.raw(
        `SELECT setval(pg_get_serial_sequence('${tableName}', 'id'), COALESCE((SELECT MAX(id) FROM ${tableName}), 1), true)`
      )
    );
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ensureUserExists = async (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    tx: any,
    jwtUser: { id: number; email: string; username: string }
  ) => {
    await tx
      .insert(schema.users)
      .values({
        id: jwtUser.id,
        email: jwtUser.email || 'collector@videogames.local',
        username: jwtUser.username || 'mmira',
        displayName: jwtUser.username || 'Coleccionista Principal',
        passwordHash: '$2a$10$restoredlocalplaceholderhash0000000000000000000000000',
      })
      .onConflictDoNothing();
    await resetSeq(tx, 'users');
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const restoreDatabaseTx = async (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    tx: any,
    jwtUser: { id: number; email: string; username: string },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    body: Record<string, any[]>
  ): Promise<Record<string, number>> => {
    const counts: Record<string, number> = {};
    await ensureUserExists(tx, jwtUser);

    for (const c of body.companies ?? []) {
      await tx
        .insert(schema.companies)
        .values({ id: Number(c.id), name: String(c.name), websiteUrl: c.websiteUrl ?? null })
        .onConflictDoUpdate({
          target: schema.companies.id,
          set: { name: String(c.name), websiteUrl: c.websiteUrl ?? null },
        });
    }
    counts.companies = (body.companies ?? []).length;

    for (const d of body.developers ?? []) {
      await tx
        .insert(schema.developers)
        .values({ id: Number(d.id), name: String(d.name), websiteUrl: d.websiteUrl ?? null })
        .onConflictDoUpdate({
          target: schema.developers.id,
          set: { name: String(d.name), websiteUrl: d.websiteUrl ?? null },
        });
    }
    counts.developers = (body.developers ?? []).length;

    for (const p of body.platforms ?? []) {
      await tx
        .insert(schema.platforms)
        .values({
          id: Number(p.id),
          abbreviation: String(p.abbreviation),
          name: String(p.name),
          companyId: p.companyId ?? null,
          releaseDateJp: p.releaseDateJp ?? null,
          releaseDateUs: p.releaseDateUs ?? null,
          releaseDateEu: p.releaseDateEu ?? null,
          generation: p.generation ?? null,
        })
        .onConflictDoUpdate({
          target: schema.platforms.id,
          set: {
            abbreviation: String(p.abbreviation),
            name: String(p.name),
            companyId: p.companyId ?? null,
            releaseDateJp: p.releaseDateJp ?? null,
            releaseDateUs: p.releaseDateUs ?? null,
            releaseDateEu: p.releaseDateEu ?? null,
            generation: p.generation ?? null,
          },
        });
    }
    counts.platforms = (body.platforms ?? []).length;

    for (const g of body.genres ?? []) {
      await tx
        .insert(schema.genres)
        .values({
          id: Number(g.id),
          code: String(g.code),
          nameEs: String(g.nameEs),
          nameEn: String(g.nameEn),
        })
        .onConflictDoUpdate({
          target: schema.genres.id,
          set: {
            code: String(g.code),
            nameEs: String(g.nameEs),
            nameEn: String(g.nameEn),
          },
        });
    }
    counts.genres = (body.genres ?? []).length;

    for (const c of body.conditions ?? []) {
      await tx
        .insert(schema.conditions)
        .values({
          id: Number(c.id),
          nameEs: String(c.nameEs),
          nameEn: String(c.nameEn),
          gradeOrder: Number(c.gradeOrder ?? 1),
        })
        .onConflictDoUpdate({
          target: schema.conditions.id,
          set: {
            nameEs: String(c.nameEs),
            nameEn: String(c.nameEn),
            gradeOrder: Number(c.gradeOrder ?? 1),
          },
        });
    }
    counts.conditions = (body.conditions ?? []).length;

    for (const m of body.markets ?? []) {
      await tx
        .insert(schema.markets)
        .values({
          id: Number(m.id),
          code: String(m.code),
          nameEs: String(m.nameEs),
          nameEn: String(m.nameEn),
          regionGroup: String(m.regionGroup ?? 'EU'),
        })
        .onConflictDoUpdate({
          target: schema.markets.id,
          set: {
            code: String(m.code),
            nameEs: String(m.nameEs),
            nameEn: String(m.nameEn),
            regionGroup: String(m.regionGroup ?? 'EU'),
          },
        });
    }
    counts.markets = (body.markets ?? []).length;

    for (const s of body.stores ?? []) {
      await tx
        .insert(schema.stores)
        .values({
          id: Number(s.id),
          name: String(s.name),
          websiteUrl: s.websiteUrl ?? null,
          isDigital: Boolean(s.isDigital),
        })
        .onConflictDoUpdate({
          target: schema.stores.id,
          set: {
            name: String(s.name),
            websiteUrl: s.websiteUrl ?? null,
            isDigital: Boolean(s.isDigital),
          },
        });
    }
    counts.stores = (body.stores ?? []).length;

    for (const nt of body.nfcFigureTypes ?? []) {
      await tx
        .insert(schema.nfcFigureTypes)
        .values({
          id: Number(nt.id),
          name: String(nt.name),
          companyId: nt.companyId ?? null,
        })
        .onConflictDoUpdate({
          target: schema.nfcFigureTypes.id,
          set: { name: String(nt.name), companyId: nt.companyId ?? null },
        });
    }
    counts.nfcFigureTypes = (body.nfcFigureTypes ?? []).length;

    for (const ns of body.nfcFigureSeries ?? []) {
      await tx
        .insert(schema.nfcFigureSeries)
        .values({
          id: Number(ns.id),
          name: String(ns.name),
          typeId: ns.typeId ?? null,
          companyId: ns.companyId ?? null,
        })
        .onConflictDoUpdate({
          target: schema.nfcFigureSeries.id,
          set: {
            name: String(ns.name),
            typeId: ns.typeId ?? null,
            companyId: ns.companyId ?? null,
          },
        });
    }
    counts.nfcFigureSeries = (body.nfcFigureSeries ?? []).length;

    for (const ser of body.series ?? []) {
      await tx
        .insert(schema.series)
        .values({
          id: Number(ser.id),
          name: String(ser.name),
          companyId: ser.companyId ?? null,
          developerId: ser.developerId ?? null,
        })
        .onConflictDoUpdate({
          target: schema.series.id,
          set: {
            name: String(ser.name),
            companyId: ser.companyId ?? null,
            developerId: ser.developerId ?? null,
          },
        });
    }
    counts.series = (body.series ?? []).length;

    for (const g of body.games ?? []) {
      const title = String(g.canonicalTitle ?? g.title ?? 'Untitled');
      await tx
        .insert(schema.games)
        .values({
          id: Number(g.id),
          title,
          localizedTitles: g.localizedTitles ?? { es: title, en: title },
          shortCode: g.shortCode ?? null,
          originalPlatformId: g.originalPlatformId ?? null,
          genreId: g.genreId ?? null,
          releaseDateJp: g.releaseDateJp ?? null,
          releaseDateUs: g.releaseDateUs ?? null,
          releaseDateEu: g.releaseDateEu ?? null,
          companyId: g.companyId ?? null,
          developerId: g.developerId ?? null,
          seriesId: g.seriesId ?? null,
          igdbId: g.igdbId ?? null,
          coverUrl: g.coverUrl ?? null,
          isPrivate: Boolean(g.isPrivate),
          createdByUserId: jwtUser.id,
        })
        .onConflictDoUpdate({
          target: schema.games.id,
          set: {
            title,
            localizedTitles: g.localizedTitles ?? { es: title, en: title },
            shortCode: g.shortCode ?? null,
            originalPlatformId: g.originalPlatformId ?? null,
            genreId: g.genreId ?? null,
            releaseDateJp: g.releaseDateJp ?? null,
            releaseDateUs: g.releaseDateUs ?? null,
            releaseDateEu: g.releaseDateEu ?? null,
            companyId: g.companyId ?? null,
            developerId: g.developerId ?? null,
            seriesId: g.seriesId ?? null,
            igdbId: g.igdbId ?? null,
            coverUrl: g.coverUrl ?? null,
            isPrivate: Boolean(g.isPrivate),
          },
        });
    }
    counts.games = (body.games ?? []).length;

    // Clear user overrides so restored games values take effect directly
    await tx
      .delete(schema.userGameOverrides)
      .where(eq(schema.userGameOverrides.userId, jwtUser.id));

    for (const b of body.barcodes ?? []) {
      if (!b.barcode || !b.gameId) continue;
      await tx
        .insert(schema.catalogBarcodes)
        .values({
          id: b.id ? Number(b.id) : undefined,
          barcode: String(b.barcode),
          gameId: Number(b.gameId),
          platformId: b.platformId ?? null,
          marketId: b.marketId ?? null,
          createdByUserId: jwtUser.id,
        })
        .onConflictDoUpdate({
          target: schema.catalogBarcodes.barcode,
          set: {
            gameId: Number(b.gameId),
            platformId: b.platformId ?? null,
            marketId: b.marketId ?? null,
          },
        });
    }
    counts.barcodes = (body.barcodes ?? []).length;

    for (const tblName of [
      'companies',
      'developers',
      'platforms',
      'genres',
      'conditions',
      'markets',
      'stores',
      'nfc_figure_types',
      'nfc_figure_series',
      'series',
      'games',
      'catalog_barcodes',
    ]) {
      await resetSeq(tx, tblName);
    }

    return counts;
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const restoreCollectionTx = async (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    tx: any,
    jwtUser: { id: number; email: string; username: string },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    body: Record<string, any>
  ): Promise<Record<string, number>> => {
    const col = body.collection as Record<string, any[]>;
    const counts: Record<string, number> = {};
    const toNumStr = (v: unknown, decimals = 2) =>
      v !== null && v !== undefined && v !== '' ? Number(v).toFixed(decimals) : null;

    await ensureUserExists(tx, jwtUser);
    for (const tbl of [
      schema.hallOfFame,
      schema.gamePlaylogs,
      schema.wantedGames,
      schema.artbookEntries,
      schema.guideEntries,
      schema.steelbookEntries,
      schema.nfcFigureEntries,
      schema.emulationConsoleEntries,
      schema.accessoryEntries,
      schema.controllerEntries,
      schema.platformEntries,
      schema.gameEntries,
    ]) {
      await tx.delete(tbl).where(eq(tbl.userId, jwtUser.id));
    }

    for (const g of col.games ?? []) {
      await tx.insert(schema.gameEntries).values({
        ...(g.id > 0 ? { id: Number(g.id) } : {}),
        userId: jwtUser.id,
        gameId: Number(g.gameId),
        platformId: g.platformId ?? null,
        purchaseDate: g.purchaseDate ?? null,
        price: toNumStr(g.price, 2),
        storeId: g.storeId ?? null,
        marketId: g.marketId ?? null,
        conditionId: g.conditionId ?? null,
        ownershipType: g.ownershipType ?? 'physical',
        isSpecialEdition: Boolean(g.isSpecialEdition),
        isFamilyShared: Boolean(g.isFamilyShared),
        barcode: g.barcode ?? null,
        notes: g.notes ?? null,
        imageUrl: g.imageUrl ?? null,
      });
    }
    counts.games = (col.games ?? []).length;

    for (const p of col.platforms ?? []) {
      await tx.insert(schema.platformEntries).values({
        ...(p.id > 0 ? { id: Number(p.id) } : {}),
        userId: jwtUser.id,
        platformId: p.platformId ?? null,
        purchaseDate: p.purchaseDate ?? null,
        price: toNumStr(p.price, 2),
        storeId: p.storeId ?? null,
        conditionId: p.conditionId ?? null,
        notes: p.notes ?? null,
        imageUrl: p.imageUrl ?? null,
      });
    }
    counts.platforms = (col.platforms ?? []).length;

    for (const c of col.controllers ?? []) {
      await tx.insert(schema.controllerEntries).values({
        ...(c.id > 0 ? { id: Number(c.id) } : {}),
        userId: jwtUser.id,
        platformId: c.platformId ?? null,
        description: c.description ?? c.notes ?? null,
        purchaseDate: c.purchaseDate ?? null,
        price: toNumStr(c.price, 2),
        storeId: c.storeId ?? null,
        conditionId: c.conditionId ?? null,
        includedWithConsole: Boolean(c.includedWithConsole),
        imageUrl: c.imageUrl ?? null,
      });
    }
    counts.controllers = (col.controllers ?? []).length;

    for (const a of col.accessories ?? []) {
      await tx.insert(schema.accessoryEntries).values({
        ...(a.id > 0 ? { id: Number(a.id) } : {}),
        userId: jwtUser.id,
        platformId: a.platformId ?? null,
        description: a.description ?? null,
        purchaseDate: a.purchaseDate ?? null,
        price: toNumStr(a.price, 2),
        storeId: a.storeId ?? null,
        conditionId: a.conditionId ?? null,
        includedWithConsole: Boolean(a.includedWithConsole),
        details: a.details ?? a.notes ?? null,
        imageUrl: a.imageUrl ?? null,
      });
    }
    counts.accessories = (col.accessories ?? []).length;

    const emulationList = col.emulationConsoles ?? col['emulation-consoles'] ?? [];
    for (const ec of emulationList) {
      await tx.insert(schema.emulationConsoleEntries).values({
        ...(ec.id > 0 ? { id: Number(ec.id) } : {}),
        userId: jwtUser.id,
        name: String(ec.name ?? 'Console'),
        purchaseDate: ec.purchaseDate ?? null,
        price: toNumStr(ec.price, 2),
        storeId: ec.storeId ?? null,
        imageUrl: ec.imageUrl ?? null,
      });
    }
    counts.emulationConsoles = emulationList.length;

    const nfcList = col.nfcFigures ?? col['nfc-figures'] ?? [];
    for (const n of nfcList) {
      await tx.insert(schema.nfcFigureEntries).values({
        ...(n.id > 0 ? { id: Number(n.id) } : {}),
        userId: jwtUser.id,
        typeId: n.typeId ?? null,
        name: String(n.name ?? 'Figure'),
        seriesId: n.seriesId ?? null,
        gameId: n.gameId ?? null,
        purchaseDate: n.purchaseDate ?? null,
        price: toNumStr(n.price, 2),
        storeId: n.storeId ?? null,
        isFamilyShared: Boolean(n.isFamilyShared),
        details: n.details ?? null,
        barcode: n.barcode ?? null,
        imageUrl: n.imageUrl ?? null,
      });
    }
    counts.nfcFigures = nfcList.length;

    for (const s of col.steelbooks ?? []) {
      await tx.insert(schema.steelbookEntries).values({
        ...(s.id > 0 ? { id: Number(s.id) } : {}),
        userId: jwtUser.id,
        gameId: s.gameId ?? null,
        platformId: s.platformId ?? null,
        purchaseDate: s.purchaseDate ?? null,
        price: toNumStr(s.price, 2),
        storeId: s.storeId ?? null,
        includedWithGame: Boolean(s.includedWithGame),
        details: s.details ?? null,
        imageUrl: s.imageUrl ?? null,
      });
    }
    counts.steelbooks = (col.steelbooks ?? []).length;

    for (const g of col.guides ?? []) {
      await tx.insert(schema.guideEntries).values({
        ...(g.id > 0 ? { id: Number(g.id) } : {}),
        userId: jwtUser.id,
        gameId: g.gameId ?? null,
        languageRaw: g.languageRaw ?? null,
        languageCode: g.languageCode ?? null,
        purchaseDate: g.purchaseDate ?? null,
        price: toNumStr(g.price, 2),
        storeId: g.storeId ?? null,
        details: g.details ?? null,
        imageUrl: g.imageUrl ?? null,
      });
    }
    counts.guides = (col.guides ?? []).length;

    for (const a of col.artbooks ?? []) {
      await tx.insert(schema.artbookEntries).values({
        ...(a.id > 0 ? { id: Number(a.id) } : {}),
        userId: jwtUser.id,
        title: String(a.title ?? 'Artbook'),
        gameId: a.gameId ?? null,
        purchaseDate: a.purchaseDate ?? null,
        price: toNumStr(a.price, 2),
        storeId: a.storeId ?? null,
        details: a.details ?? null,
        imageUrl: a.imageUrl ?? null,
      });
    }
    counts.artbooks = (col.artbooks ?? []).length;

    for (const p of body.backlog ?? []) {
      await tx.insert(schema.gamePlaylogs).values({
        ...(p.id > 0 ? { id: Number(p.id) } : {}),
        userId: jwtUser.id,
        gameId: Number(p.gameId),
        platformId: p.platformId ?? null,
        status: p.status ?? 'to_play',
        addedDate: p.addedDate ?? null,
        startedDate: p.startedDate ?? null,
        finishedDate: p.finishedDate ?? null,
        hoursPlayed: toNumStr(p.hoursPlayed, 1),
        score: toNumStr(p.score, 1),
        comments: p.comments ?? null,
        sortOrder: Number(p.sortOrder ?? 0),
      });
    }
    counts.backlog = (body.backlog ?? []).length;

    for (const w of body.wanted ?? []) {
      await tx.insert(schema.wantedGames).values({
        ...(w.id > 0 ? { id: Number(w.id) } : {}),
        userId: jwtUser.id,
        name: String(w.name ?? 'Game'),
        platformId: w.platformId ?? null,
        maxPrice: toNumStr(w.maxPrice, 2),
        gameId: w.gameId ?? null,
        purchasedGameEntryId: w.purchasedGameEntryId ?? null,
        addedDate: w.addedDate ?? null,
      });
    }
    counts.wanted = (body.wanted ?? []).length;

    for (const h of body.hallOfFame ?? []) {
      if (!h.gameEntryId) continue;
      await tx.insert(schema.hallOfFame).values({
        ...(h.id > 0 ? { id: Number(h.id) } : {}),
        userId: jwtUser.id,
        gameEntryId: Number(h.gameEntryId),
        reason: h.reason ?? null,
        sortOrder: Number(h.sortOrder ?? 0),
      });
    }
    counts.hallOfFame = (body.hallOfFame ?? []).length;

    for (const tblName of [
      'game_entries',
      'platform_entries',
      'controller_entries',
      'accessory_entries',
      'emulation_console_entries',
      'nfc_figure_entries',
      'steelbook_entries',
      'guide_entries',
      'artbook_entries',
      'game_playlogs',
      'wanted_games',
      'hall_of_fame',
    ]) {
      await resetSeq(tx, tblName);
    }

    return counts;
  };

  // Restore catalog/database JSON backup (games + master lookup tables)
  app.post(
    '/api/v1/sync/restore-database',
    { bodyLimit: 50 * 1024 * 1024 },
    async (request, reply) => {
      const jwtUser = await authenticateOrDefault(request, reply);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const body = (request.body ?? {}) as Record<string, any[]>;
      if (!Array.isArray(body.games) && !Array.isArray(body.platforms)) {
        return reply.status(400).send({ error: 'Invalid database backup JSON' });
      }

      const db = await getDb();
      const counts = await db.transaction((tx) => restoreDatabaseTx(tx, jwtUser, body));
      return { restored: true, counts };
    }
  );

  // Restore collection JSON backup (all 9 categories, backlog, hallOfFame, wanted)
  app.post(
    '/api/v1/sync/restore-collection',
    { bodyLimit: 50 * 1024 * 1024 },
    async (request, reply) => {
      const jwtUser = await authenticateOrDefault(request, reply);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const body = (request.body ?? {}) as Record<string, any>;
      const col = body.collection as Record<string, any[]> | undefined;
      if (!col || !Array.isArray(col.games)) {
        return reply.status(400).send({ error: 'Invalid collection backup JSON' });
      }

      const db = await getDb();
      const counts = await db.transaction((tx) => restoreCollectionTx(tx, jwtUser, body));
      return { restored: true, counts };
    }
  );

  // Restore ALL data (database + collection + backlog + wanted + hallOfFame) in a single atomic transaction
  app.post(
    '/api/v1/sync/restore-all',
    { bodyLimit: 50 * 1024 * 1024 },
    async (request, reply) => {
      const jwtUser = await authenticateOrDefault(request, reply);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const body = (request.body ?? {}) as Record<string, any>;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const dbPayload = (body.database ?? {}) as Record<string, any[]>;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const colPayload = (body.collectionData ?? body) as Record<string, any>;

      if (
        (!Array.isArray(dbPayload.games) && !Array.isArray(dbPayload.platforms)) ||
        !colPayload.collection ||
        !Array.isArray(colPayload.collection.games)
      ) {
        return reply.status(400).send({ error: 'Invalid full backup JSON' });
      }

      const db = await getDb();
      const result = await db.transaction(async (tx) => {
        const databaseCounts = await restoreDatabaseTx(tx, jwtUser, dbPayload);
        const collectionCounts = await restoreCollectionTx(tx, jwtUser, colPayload);
        return { database: databaseCounts, collection: collectionCounts };
      });

      return { restored: true, counts: result };
    }
  );
}
