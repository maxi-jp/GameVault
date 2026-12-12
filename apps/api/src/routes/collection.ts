import type { FastifyInstance } from 'fastify';
import { eq, and } from 'drizzle-orm';
import {
  CreateGameEntrySchema,
  CreateWishlistItemSchema,
  CreateGamePlaylogSchema,
  CreateHallOfFameSchema,
  type CollectionCategory,
} from '@videogames-db/shared';
import { getDb, bumpDataVersion } from '../db/client.js';
import * as schema from '../db/schema.js';
import { authenticateOrDefault } from './auth.js';
import { resolveEffectiveGame } from './catalog.js';

export type SortField =
  | 'title'
  | 'platform'
  | 'market'
  | 'isSpecialEdition'
  | 'ownershipType'
  | 'language'
  | 'linkedGame'
  | 'nfcType'
  | 'nfcSeries'
  | 'includedWithConsole'
  | 'includedWithGame'
  | 'purchaseDate'
  | 'store'
  | 'condition'
  | 'price';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function sortCollectionItems(items: any[], sortBy?: string, sortDir?: string) {
  if (!sortBy) return items;
  const dir = sortDir === 'desc' ? -1 : 1;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const getPrimaryLabel = (item: any): string =>
    (
      item.title ??
      item.name ??
      item.description ??
      item.game?.title ??
      item.platform?.name ??
      ''
    ).toString();

  return [...items].sort((a, b) => {
    if (sortBy === 'title') {
      return getPrimaryLabel(a).localeCompare(getPrimaryLabel(b), 'es', { sensitivity: 'base' }) * dir;
    }
    if (sortBy === 'linkedGame') {
      const ga = a.game?.title ?? '';
      const gb = b.game?.title ?? '';
      if (!ga && !gb) return 0;
      if (!ga) return 1;
      if (!gb) return -1;
      return ga.localeCompare(gb, 'es', { sensitivity: 'base' }) * dir;
    }
    if (sortBy === 'language') {
      const la = a.languageRaw ?? '';
      const lb = b.languageRaw ?? '';
      if (!la && !lb) return 0;
      if (!la) return 1;
      if (!lb) return -1;
      return la.localeCompare(lb, 'es', { sensitivity: 'base' }) * dir;
    }
    if (sortBy === 'nfcType') {
      const ta = a.nfcType?.name ?? '';
      const tb = b.nfcType?.name ?? '';
      return ta.localeCompare(tb, 'es', { sensitivity: 'base' }) * dir;
    }
    if (sortBy === 'nfcSeries') {
      const sa = a.nfcSeries?.name ?? '';
      const sb = b.nfcSeries?.name ?? '';
      return sa.localeCompare(sb, 'es', { sensitivity: 'base' }) * dir;
    }
    if (sortBy === 'includedWithConsole') {
      const ia = a.includedWithConsole ? 1 : 0;
      const ib = b.includedWithConsole ? 1 : 0;
      return (ia - ib) * dir;
    }
    if (sortBy === 'includedWithGame') {
      const ia = a.includedWithGame ? 1 : 0;
      const ib = b.includedWithGame ? 1 : 0;
      return (ia - ib) * dir;
    }
    if (sortBy === 'platform') {
      const pa = a.platform?.abbreviation ?? a.nfcType?.name ?? '';
      const pb = b.platform?.abbreviation ?? b.nfcType?.name ?? '';
      return pa.localeCompare(pb, 'es', { sensitivity: 'base' }) * dir;
    }
    if (sortBy === 'market') {
      const ma = a.market?.code ?? '';
      const mb = b.market?.code ?? '';
      return ma.localeCompare(mb, 'es', { sensitivity: 'base' }) * dir;
    }
    if (sortBy === 'isSpecialEdition') {
      const ea = a.isSpecialEdition ? 1 : 0;
      const eb = b.isSpecialEdition ? 1 : 0;
      if (ea !== eb) return (ea - eb) * dir;
      return getPrimaryLabel(a).localeCompare(getPrimaryLabel(b), 'es', { sensitivity: 'base' });
    }
    if (sortBy === 'ownershipType') {
      const oa = a.ownershipType ?? 'physical';
      const ob = b.ownershipType ?? 'physical';
      const cmp = oa.localeCompare(ob, 'es', { sensitivity: 'base' }) * dir;
      return cmp !== 0
        ? cmp
        : getPrimaryLabel(a).localeCompare(getPrimaryLabel(b), 'es', { sensitivity: 'base' });
    }
    if (sortBy === 'purchaseDate') {
      const da = a.purchaseDate ?? '';
      const db = b.purchaseDate ?? '';
      if (!da && !db) return 0;
      if (!da) return 1;
      if (!db) return -1;
      return da.localeCompare(db) * dir;
    }
    if (sortBy === 'store') {
      const sa = a.store?.name ?? '';
      const sb = b.store?.name ?? '';
      if (!sa && !sb) return 0;
      if (!sa) return 1;
      if (!sb) return -1;
      return sa.localeCompare(sb, 'es', { sensitivity: 'base' }) * dir;
    }
    if (sortBy === 'condition') {
      // Order by gradeOrder (1 = Nuevo precintado ... 7 = Muy mal) or fallback to string
      const ca = a.condition?.gradeOrder ?? a.conditionId ?? 999;
      const cb = b.condition?.gradeOrder ?? b.conditionId ?? 999;
      if (ca !== cb) return (ca - cb) * dir;
      const la = a.languageRaw ?? '';
      const lb = b.languageRaw ?? '';
      return la.localeCompare(lb) * dir;
    }
    if (sortBy === 'price') {
      const pa = a.price ?? a.targetPrice ?? -1;
      const pb = b.price ?? b.targetPrice ?? -1;
      return (Number(pa) - Number(pb)) * dir;
    }
    return 0;
  });
}

export async function registerCollectionRoutes(app: FastifyInstance) {
  // In-Store Instant Ownership Check (by query, gameId, or barcode)
  app.get('/api/v1/collection/check-ownership', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const query = request.query as {
      q?: string;
      gameId?: string;
      platformId?: string;
      barcode?: string;
      includeFamily?: string;
      locale?: string;
    };
    const locale: 'es' | 'en' = query.locale === 'en' ? 'en' : 'es';
    const includeFamily = query.includeFamily !== 'false';
    const targetPlatformId = query.platformId ? Number(query.platformId) : null;

    const db = await getDb();
    const [
      allGames,
      userOverrides,
      platformsList,
      conditionsList,
      marketsList,
      storesList,
      userGameEntries,
      userSteelbooks,
      userGuides,
      userArtbooks,
      userNfc,
      userWishlist,
      barcodeRegistry,
    ] = await Promise.all([
      db.select().from(schema.games),
      db.select().from(schema.userGameOverrides).where(eq(schema.userGameOverrides.userId, jwtUser.id)),
      db.select().from(schema.platforms),
      db.select().from(schema.conditions),
      db.select().from(schema.markets),
      db.select().from(schema.stores),
      db.select().from(schema.gameEntries).where(eq(schema.gameEntries.userId, jwtUser.id)),
      db.select().from(schema.steelbookEntries).where(eq(schema.steelbookEntries.userId, jwtUser.id)),
      db.select().from(schema.guideEntries).where(eq(schema.guideEntries.userId, jwtUser.id)),
      db.select().from(schema.artbookEntries).where(eq(schema.artbookEntries.userId, jwtUser.id)),
      db.select().from(schema.nfcFigureEntries).where(eq(schema.nfcFigureEntries.userId, jwtUser.id)),
      db.select().from(schema.wishlistItems).where(eq(schema.wishlistItems.userId, jwtUser.id)),
      db.select().from(schema.catalogBarcodes),
    ]);

    const overrideMap = new Map(userOverrides.map((o) => [o.gameId, o]));
    const platformMap = new Map(platformsList.map((p) => [p.id, p]));
    const conditionMap = new Map(conditionsList.map((c) => [c.id, c]));
    const marketMap = new Map(marketsList.map((m) => [m.id, m]));
    const storeMap = new Map(storesList.map((s) => [s.id, s]));

    const matchedGameIds = new Set<number>();

    if (query.gameId) {
      matchedGameIds.add(Number(query.gameId));
    } else if (query.barcode) {
      const code = query.barcode.trim();
      for (const b of barcodeRegistry) {
        if (b.barcode === code && b.gameId) matchedGameIds.add(b.gameId);
      }
      for (const ge of userGameEntries) {
        if (ge.barcode === code) matchedGameIds.add(ge.gameId);
      }
    } else if (query.q) {
      const q = query.q.trim().toLowerCase();
      for (const g of allGames) {
        const eff = resolveEffectiveGame(g, overrideMap.get(g.id), locale);
        const matches =
          eff.title.toLowerCase().includes(q) ||
          eff.canonicalTitle.toLowerCase().includes(q) ||
          (eff.shortCode?.toLowerCase().includes(q) ?? false) ||
          (eff.localizedTitles?.es?.toLowerCase().includes(q) ?? false) ||
          (eff.localizedTitles?.en?.toLowerCase().includes(q) ?? false) ||
          (eff.localizedTitles?.ja?.toLowerCase().includes(q) ?? false) ||
          (eff.localizedTitles?.aliases?.some((a) => a.toLowerCase().includes(q)) ?? false);
        if (matches) {
          matchedGameIds.add(g.id);
        }
      }
    }

    const filteredEntries = includeFamily
      ? userGameEntries
      : userGameEntries.filter((e) => !e.isFamilyShared);

    const results = Array.from(matchedGameIds)
      .slice(0, 60)
      .map((gid) => {
        const rawGame = allGames.find((g) => g.id === gid);
        if (!rawGame) return null;
        const game = resolveEffectiveGame(rawGame, overrideMap.get(gid), locale);
        const copies = filteredEntries.filter((e) => e.gameId === gid);
        const familyCopies = userGameEntries.filter((e) => e.gameId === gid && e.isFamilyShared);

        const ownedOnTargetPlatform = targetPlatformId
          ? copies.some((c) => c.platformId === targetPlatformId)
          : copies.length > 0;
        const ownedOnOtherPlatforms = targetPlatformId
          ? copies.some((c) => c.platformId !== targetPlatformId)
          : false;
        const onWishlist = userWishlist.some((w) => w.gameId === gid);

        let status:
          | 'OWNED_ON_PLATFORM'
          | 'OWNED_OTHER_PLATFORM'
          | 'FAMILY_ONLY'
          | 'ON_WISHLIST'
          | 'NOT_OWNED' = 'NOT_OWNED';

        if (ownedOnTargetPlatform && copies.some((c) => !c.isFamilyShared)) {
          status = 'OWNED_ON_PLATFORM';
        } else if (ownedOnOtherPlatforms && copies.some((c) => !c.isFamilyShared)) {
          status = 'OWNED_OTHER_PLATFORM';
        } else if (familyCopies.length > 0) {
          status = 'FAMILY_ONLY';
        } else if (onWishlist) {
          status = 'ON_WISHLIST';
        }

        return {
          game,
          originalPlatform: game.originalPlatformId
            ? platformMap.get(game.originalPlatformId) ?? null
            : null,
          status,
          copies: copies.map((c) => ({
            ...c,
            price: c.price ? Number(c.price) : null,
            platform: c.platformId ? platformMap.get(c.platformId) ?? null : null,
            condition: c.conditionId ? conditionMap.get(c.conditionId) ?? null : null,
            market: c.marketId ? marketMap.get(c.marketId) ?? null : null,
            store: c.storeId ? storeMap.get(c.storeId) ?? null : null,
          })),
          ancillaryCounts: {
            steelbooks: userSteelbooks.filter((s) => s.gameId === gid).length,
            guides: userGuides.filter((g) => g.gameId === gid).length,
            artbooks: userArtbooks.filter((a) => a.gameId === gid).length,
            nfcFigures: userNfc.filter((n) => n.gameId === gid).length,
          },
          onWishlist,
        };
      })
      .filter(Boolean);

    return {
      total: results.length,
      results,
    };
  });

  // Get items for any of the 9 collection categories with full field sorting (asc/desc)
  app.get('/api/v1/collection/:category', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const { category } = request.params as { category: CollectionCategory | 'wishlist' };
    const query = request.query as {
      q?: string;
      platformId?: string;
      conditionId?: string;
      marketId?: string;
      storeId?: string;
      includeFamily?: string;
      locale?: string;
      limit?: string;
      offset?: string;
      sortBy?: string;
      sortDir?: string;
    };
    const locale: 'es' | 'en' = query.locale === 'en' ? 'en' : 'es';
    const includeFamily = query.includeFamily !== 'false';
    const searchQ = (query.q ?? '').trim().toLowerCase();
    const limit = Math.min(Number(query.limit ?? 500), 5000);
    const offset = Number(query.offset ?? 0);

    const db = await getDb();
    const [
      allGames,
      userOverrides,
      platformsList,
      conditionsList,
      marketsList,
      storesList,
      genresList,
      seriesList,
      nfcTypesList,
      nfcSeriesList,
    ] = await Promise.all([
      db.select().from(schema.games),
      db.select().from(schema.userGameOverrides).where(eq(schema.userGameOverrides.userId, jwtUser.id)),
      db.select().from(schema.platforms),
      db.select().from(schema.conditions),
      db.select().from(schema.markets),
      db.select().from(schema.stores),
      db.select().from(schema.genres),
      db.select().from(schema.series),
      db.select().from(schema.nfcFigureTypes),
      db.select().from(schema.nfcFigureSeries),
    ]);

    const overrideMap = new Map(userOverrides.map((o) => [o.gameId, o]));
    const gameMap = new Map(
      allGames.map((g) => [g.id, resolveEffectiveGame(g, overrideMap.get(g.id), locale)])
    );
    const platformMap = new Map(platformsList.map((p) => [p.id, p]));
    const conditionMap = new Map(
      conditionsList.map((c) => [c.id, { ...c, name: locale === 'en' ? c.nameEn : c.nameEs }])
    );
    const marketMap = new Map(
      marketsList.map((m) => [m.id, { ...m, name: locale === 'en' ? m.nameEn : m.nameEs }])
    );
    const storeMap = new Map(storesList.map((s) => [s.id, s]));
    const genreMap = new Map(
      genresList.map((g) => [g.id, { ...g, name: locale === 'en' ? g.nameEn : g.nameEs }])
    );
    const seriesMap = new Map(seriesList.map((s) => [s.id, s]));
    const nfcTypeMap = new Map(nfcTypesList.map((t) => [t.id, t]));
    const nfcSeriesMap = new Map(nfcSeriesList.map((s) => [s.id, s]));

    if (category === 'games') {
      let rows = await db
        .select()
        .from(schema.gameEntries)
        .where(eq(schema.gameEntries.userId, jwtUser.id));

      if (!includeFamily) rows = rows.filter((r) => !r.isFamilyShared);
      if (query.platformId) rows = rows.filter((r) => r.platformId === Number(query.platformId));
      if (query.conditionId) rows = rows.filter((r) => r.conditionId === Number(query.conditionId));
      if (query.marketId) rows = rows.filter((r) => r.marketId === Number(query.marketId));
      if (query.storeId) rows = rows.filter((r) => r.storeId === Number(query.storeId));

      let enriched = rows.map((r) => {
        const game = gameMap.get(r.gameId);
        return {
          ...r,
          price: r.price !== null ? Number(r.price) : null,
          game,
          genre: game?.genreId ? genreMap.get(game.genreId) ?? null : null,
          series: game?.seriesId ? seriesMap.get(game.seriesId) ?? null : null,
          platform: r.platformId ? platformMap.get(r.platformId) ?? null : null,
          condition: r.conditionId ? conditionMap.get(r.conditionId) ?? null : null,
          market: r.marketId ? marketMap.get(r.marketId) ?? null : null,
          store: r.storeId ? storeMap.get(r.storeId) ?? null : null,
        };
      });

      if (searchQ) {
        enriched = enriched.filter((item) => {
          const g = item.game;
          const inTitle = g?.title.toLowerCase().includes(searchQ) ?? false;
          const inShort = g?.shortCode?.toLowerCase().includes(searchQ) ?? false;
          const inNotes = item.notes?.toLowerCase().includes(searchQ) ?? false;
          const inPlatform = item.platform?.abbreviation.toLowerCase().includes(searchQ) ?? false;
          const inSeries = item.series?.name.toLowerCase().includes(searchQ) ?? false;
          return inTitle || inShort || inNotes || inPlatform || inSeries;
        });
      }

      const sorted = sortCollectionItems(enriched, query.sortBy, query.sortDir);
      return {
        category,
        total: sorted.length,
        items: sorted.slice(offset, offset + limit),
      };
    }

    if (category === 'platforms') {
      let rows = await db
        .select()
        .from(schema.platformEntries)
        .where(eq(schema.platformEntries.userId, jwtUser.id));
      if (query.platformId) rows = rows.filter((r) => r.platformId === Number(query.platformId));
      const enriched = rows
        .map((r) => ({
          ...r,
          price: r.price !== null ? Number(r.price) : null,
          platform: r.platformId ? platformMap.get(r.platformId) ?? null : null,
          condition: r.conditionId ? conditionMap.get(r.conditionId) ?? null : null,
          store: r.storeId ? storeMap.get(r.storeId) ?? null : null,
        }))
        .filter((r) =>
          searchQ
            ? (r.platform?.name.toLowerCase().includes(searchQ) ?? false) ||
              (r.platform?.abbreviation.toLowerCase().includes(searchQ) ?? false) ||
              (r.notes?.toLowerCase().includes(searchQ) ?? false)
            : true
        );
      const sorted = sortCollectionItems(enriched, query.sortBy, query.sortDir);
      return { category, total: sorted.length, items: sorted.slice(offset, offset + limit) };
    }

    if (category === 'controllers') {
      let rows = await db
        .select()
        .from(schema.controllerEntries)
        .where(eq(schema.controllerEntries.userId, jwtUser.id));
      if (query.platformId) rows = rows.filter((r) => r.platformId === Number(query.platformId));
      const enriched = rows
        .map((r) => ({
          ...r,
          price: r.price !== null ? Number(r.price) : null,
          platform: r.platformId ? platformMap.get(r.platformId) ?? null : null,
          condition: r.conditionId ? conditionMap.get(r.conditionId) ?? null : null,
          store: r.storeId ? storeMap.get(r.storeId) ?? null : null,
        }))
        .filter((r) =>
          searchQ
            ? (r.description?.toLowerCase().includes(searchQ) ?? false) ||
              (r.platform?.name.toLowerCase().includes(searchQ) ?? false)
            : true
        );
      const sorted = sortCollectionItems(enriched, query.sortBy, query.sortDir);
      return { category, total: sorted.length, items: sorted.slice(offset, offset + limit) };
    }

    if (category === 'accessories') {
      let rows = await db
        .select()
        .from(schema.accessoryEntries)
        .where(eq(schema.accessoryEntries.userId, jwtUser.id));
      if (query.platformId) rows = rows.filter((r) => r.platformId === Number(query.platformId));
      const enriched = rows
        .map((r) => ({
          ...r,
          price: r.price !== null ? Number(r.price) : null,
          platform: r.platformId ? platformMap.get(r.platformId) ?? null : null,
          condition: r.conditionId ? conditionMap.get(r.conditionId) ?? null : null,
          store: r.storeId ? storeMap.get(r.storeId) ?? null : null,
        }))
        .filter((r) =>
          searchQ
            ? (r.description?.toLowerCase().includes(searchQ) ?? false) ||
              (r.details?.toLowerCase().includes(searchQ) ?? false) ||
              (r.platform?.name.toLowerCase().includes(searchQ) ?? false)
            : true
        );
      const sorted = sortCollectionItems(enriched, query.sortBy, query.sortDir);
      return { category, total: sorted.length, items: sorted.slice(offset, offset + limit) };
    }

    if (category === 'emulation-consoles') {
      const rows = await db
        .select()
        .from(schema.emulationConsoleEntries)
        .where(eq(schema.emulationConsoleEntries.userId, jwtUser.id));
      const enriched = rows
        .map((r) => ({
          ...r,
          price: r.price !== null ? Number(r.price) : null,
          store: r.storeId ? storeMap.get(r.storeId) ?? null : null,
        }))
        .filter((r) => (searchQ ? r.name.toLowerCase().includes(searchQ) : true));
      const sorted = sortCollectionItems(enriched, query.sortBy, query.sortDir);
      return { category, total: sorted.length, items: sorted.slice(offset, offset + limit) };
    }

    if (category === 'nfc-figures') {
      let rows = await db
        .select()
        .from(schema.nfcFigureEntries)
        .where(eq(schema.nfcFigureEntries.userId, jwtUser.id));
      if (!includeFamily) rows = rows.filter((r) => !r.isFamilyShared);
      const enriched = rows
        .map((r) => ({
          ...r,
          price: r.price !== null ? Number(r.price) : null,
          nfcType: r.typeId ? nfcTypeMap.get(r.typeId) ?? null : null,
          nfcSeries: r.seriesId ? nfcSeriesMap.get(r.seriesId) ?? null : null,
          game: r.gameId ? gameMap.get(r.gameId) ?? null : null,
          store: r.storeId ? storeMap.get(r.storeId) ?? null : null,
        }))
        .filter((r) =>
          searchQ
            ? r.name.toLowerCase().includes(searchQ) ||
              (r.nfcSeries?.name.toLowerCase().includes(searchQ) ?? false) ||
              (r.game?.title.toLowerCase().includes(searchQ) ?? false)
            : true
        );
      const sorted = sortCollectionItems(enriched, query.sortBy, query.sortDir);
      return { category, total: sorted.length, items: sorted.slice(offset, offset + limit) };
    }

    if (category === 'steelbooks') {
      const rows = await db
        .select()
        .from(schema.steelbookEntries)
        .where(eq(schema.steelbookEntries.userId, jwtUser.id));
      const enriched = rows
        .map((r) => ({
          ...r,
          price: r.price !== null ? Number(r.price) : null,
          game: r.gameId ? gameMap.get(r.gameId) ?? null : null,
          platform: r.platformId ? platformMap.get(r.platformId) ?? null : null,
          store: r.storeId ? storeMap.get(r.storeId) ?? null : null,
        }))
        .filter((r) =>
          searchQ
            ? (r.game?.title.toLowerCase().includes(searchQ) ?? false) ||
              (r.details?.toLowerCase().includes(searchQ) ?? false)
            : true
        );
      const sorted = sortCollectionItems(enriched, query.sortBy, query.sortDir);
      return { category, total: sorted.length, items: sorted.slice(offset, offset + limit) };
    }

    if (category === 'guides') {
      const rows = await db
        .select()
        .from(schema.guideEntries)
        .where(eq(schema.guideEntries.userId, jwtUser.id));
      const enriched = rows
        .map((r) => ({
          ...r,
          price: r.price !== null ? Number(r.price) : null,
          game: r.gameId ? gameMap.get(r.gameId) ?? null : null,
          store: r.storeId ? storeMap.get(r.storeId) ?? null : null,
        }))
        .filter((r) =>
          searchQ
            ? (r.game?.title.toLowerCase().includes(searchQ) ?? false) ||
              (r.details?.toLowerCase().includes(searchQ) ?? false)
            : true
        );
      const sorted = sortCollectionItems(enriched, query.sortBy, query.sortDir);
      return { category, total: sorted.length, items: sorted.slice(offset, offset + limit) };
    }

    if (category === 'artbooks') {
      const rows = await db
        .select()
        .from(schema.artbookEntries)
        .where(eq(schema.artbookEntries.userId, jwtUser.id));
      const enriched = rows
        .map((r) => ({
          ...r,
          price: r.price !== null ? Number(r.price) : null,
          game: r.gameId ? gameMap.get(r.gameId) ?? null : null,
          store: r.storeId ? storeMap.get(r.storeId) ?? null : null,
        }))
        .filter((r) =>
          searchQ
            ? r.title.toLowerCase().includes(searchQ) ||
              (r.game?.title.toLowerCase().includes(searchQ) ?? false)
            : true
        );
      const sorted = sortCollectionItems(enriched, query.sortBy, query.sortDir);
      return { category, total: sorted.length, items: sorted.slice(offset, offset + limit) };
    }

    if (category === 'wishlist') {
      const rows = await db
        .select()
        .from(schema.wishlistItems)
        .where(eq(schema.wishlistItems.userId, jwtUser.id));
      const enriched = rows.map((r) => ({
        ...r,
        targetPrice: r.targetPrice !== null ? Number(r.targetPrice) : null,
        game: r.gameId ? gameMap.get(r.gameId) ?? null : null,
        platform: r.platformId ? platformMap.get(r.platformId) ?? null : null,
        market: r.marketId ? marketMap.get(r.marketId) ?? null : null,
      }));
      const sorted = sortCollectionItems(enriched, query.sortBy, query.sortDir);
      return { category, total: sorted.length, items: sorted };
    }

    return reply.status(400).send({ error: `Unsupported category: ${category}` });
  });

  // Create item in any of the 9 collection categories or wishlist
  app.post('/api/v1/collection/:category', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const { category } = request.params as { category: CollectionCategory | 'wishlist' };
    const body = request.body as Record<string, unknown>;
    const db = await getDb();

    if (category === 'games') {
      const parsed = CreateGameEntrySchema.safeParse(body);
      if (!parsed.success) {
        return reply.status(400).send({ error: 'Invalid game entry', details: parsed.error.flatten() });
      }
      const d = parsed.data;
      const [created] = await db
        .insert(schema.gameEntries)
        .values({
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
          imageUrl: d.imageUrl ?? null,
        })
        .returning();

      if (d.barcode) {
        await db
          .insert(schema.catalogBarcodes)
          .values({
            barcode: d.barcode,
            itemType: 'game',
            gameId: d.gameId,
            platformId: d.platformId ?? null,
            marketId: d.marketId ?? null,
            createdByUserId: jwtUser.id,
          })
          .onConflictDoNothing();
      }
      return reply.status(201).send({ ...created, price: created.price ? Number(created.price) : null });
    }

    if (category === 'wishlist') {
      const parsed = CreateWishlistItemSchema.safeParse(body);
      if (!parsed.success) {
        return reply.status(400).send({ error: 'Invalid wishlist item', details: parsed.error.flatten() });
      }
      const d = parsed.data;
      const [created] = await db
        .insert(schema.wishlistItems)
        .values({
          userId: jwtUser.id,
          category: d.category,
          gameId: d.gameId ?? null,
          platformId: d.platformId ?? null,
          marketId: d.marketId ?? null,
          customTitle: d.customTitle ?? null,
          targetPrice: d.targetPrice !== undefined && d.targetPrice !== null ? d.targetPrice.toFixed(2) : null,
          priority: d.priority,
          notes: d.notes ?? null,
          imageUrl: d.imageUrl ?? null,
        })
        .returning();
      return reply.status(201).send(created);
    }

    if (category === 'platforms') {
      const [created] = await db
        .insert(schema.platformEntries)
        .values({
          userId: jwtUser.id,
          platformId: body.platformId ? Number(body.platformId) : null,
          purchaseDate: body.purchaseDate ? String(body.purchaseDate) : null,
          price: body.price !== undefined && body.price !== null ? Number(body.price).toFixed(2) : null,
          storeId: body.storeId ? Number(body.storeId) : null,
          conditionId: body.conditionId ? Number(body.conditionId) : null,
          notes: body.notes ? String(body.notes) : null,
          imageUrl: body.imageUrl ? String(body.imageUrl) : null,
        })
        .returning();
      return reply.status(201).send(created);
    }

    if (category === 'controllers') {
      const [created] = await db
        .insert(schema.controllerEntries)
        .values({
          userId: jwtUser.id,
          platformId: body.platformId ? Number(body.platformId) : null,
          includedWithConsole: Boolean(body.includedWithConsole),
          description: body.description ? String(body.description) : null,
          purchaseDate: body.purchaseDate ? String(body.purchaseDate) : null,
          price: body.price !== undefined && body.price !== null ? Number(body.price).toFixed(2) : null,
          storeId: body.storeId ? Number(body.storeId) : null,
          conditionId: body.conditionId ? Number(body.conditionId) : null,
          imageUrl: body.imageUrl ? String(body.imageUrl) : null,
        })
        .returning();
      return reply.status(201).send(created);
    }

    if (category === 'accessories') {
      const [created] = await db
        .insert(schema.accessoryEntries)
        .values({
          userId: jwtUser.id,
          platformId: body.platformId ? Number(body.platformId) : null,
          includedWithConsole: Boolean(body.includedWithConsole),
          description: body.description ? String(body.description) : null,
          purchaseDate: body.purchaseDate ? String(body.purchaseDate) : null,
          price: body.price !== undefined && body.price !== null ? Number(body.price).toFixed(2) : null,
          storeId: body.storeId ? Number(body.storeId) : null,
          conditionId: body.conditionId ? Number(body.conditionId) : null,
          details: body.details ? String(body.details) : null,
          imageUrl: body.imageUrl ? String(body.imageUrl) : null,
        })
        .returning();
      return reply.status(201).send(created);
    }

    if (category === 'emulation-consoles') {
      const [created] = await db
        .insert(schema.emulationConsoleEntries)
        .values({
          userId: jwtUser.id,
          name: String(body.name ?? 'Emulation Handheld'),
          purchaseDate: body.purchaseDate ? String(body.purchaseDate) : null,
          price: body.price !== undefined && body.price !== null ? Number(body.price).toFixed(2) : null,
          storeId: body.storeId ? Number(body.storeId) : null,
          imageUrl: body.imageUrl ? String(body.imageUrl) : null,
        })
        .returning();
      return reply.status(201).send(created);
    }

    if (category === 'nfc-figures') {
      const [created] = await db
        .insert(schema.nfcFigureEntries)
        .values({
          userId: jwtUser.id,
          typeId: body.typeId ? Number(body.typeId) : null,
          name: String(body.name ?? 'NFC Figure'),
          seriesId: body.seriesId ? Number(body.seriesId) : null,
          gameId: body.gameId ? Number(body.gameId) : null,
          purchaseDate: body.purchaseDate ? String(body.purchaseDate) : null,
          price: body.price !== undefined && body.price !== null ? Number(body.price).toFixed(2) : null,
          storeId: body.storeId ? Number(body.storeId) : null,
          isFamilyShared: Boolean(body.isFamilyShared),
          details: body.details ? String(body.details) : null,
          imageUrl: body.imageUrl ? String(body.imageUrl) : null,
        })
        .returning();
      return reply.status(201).send(created);
    }

    if (category === 'steelbooks') {
      const [created] = await db
        .insert(schema.steelbookEntries)
        .values({
          userId: jwtUser.id,
          gameId: body.gameId ? Number(body.gameId) : null,
          platformId: body.platformId ? Number(body.platformId) : null,
          purchaseDate: body.purchaseDate ? String(body.purchaseDate) : null,
          price: body.price !== undefined && body.price !== null ? Number(body.price).toFixed(2) : null,
          storeId: body.storeId ? Number(body.storeId) : null,
          includedWithGame: Boolean(body.includedWithGame),
          details: body.details ? String(body.details) : null,
          imageUrl: body.imageUrl ? String(body.imageUrl) : null,
        })
        .returning();
      return reply.status(201).send(created);
    }

    if (category === 'guides') {
      const [created] = await db
        .insert(schema.guideEntries)
        .values({
          userId: jwtUser.id,
          gameId: body.gameId ? Number(body.gameId) : null,
          languageRaw: body.languageRaw ? String(body.languageRaw) : null,
          languageCode: body.languageCode ? String(body.languageCode) : null,
          purchaseDate: body.purchaseDate ? String(body.purchaseDate) : null,
          price: body.price !== undefined && body.price !== null ? Number(body.price).toFixed(2) : null,
          storeId: body.storeId ? Number(body.storeId) : null,
          details: body.details ? String(body.details) : null,
          imageUrl: body.imageUrl ? String(body.imageUrl) : null,
        })
        .returning();
      return reply.status(201).send(created);
    }

    if (category === 'artbooks') {
      const [created] = await db
        .insert(schema.artbookEntries)
        .values({
          userId: jwtUser.id,
          title: String(body.title ?? 'Artbook'),
          gameId: body.gameId ? Number(body.gameId) : null,
          purchaseDate: body.purchaseDate ? String(body.purchaseDate) : null,
          price: body.price !== undefined && body.price !== null ? Number(body.price).toFixed(2) : null,
          storeId: body.storeId ? Number(body.storeId) : null,
          details: body.details ? String(body.details) : null,
          imageUrl: body.imageUrl ? String(body.imageUrl) : null,
        })
        .returning();
      return reply.status(201).send(created);
    }

    return reply.status(400).send({ error: `Unsupported category: ${category}` });
  });

  // Update an item in any of the 9 collection categories or wishlist
  app.patch('/api/v1/collection/:category/:id', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const { category, id } = request.params as {
      category: CollectionCategory | 'wishlist';
      id: string;
    };
    const itemId = Number(id);
    const body = request.body as Record<string, unknown>;
    const db = await getDb();

    const toPrice = (val: unknown) =>
      val !== undefined && val !== null && val !== '' ? Number(val).toFixed(2) : null;

    if (category === 'games') {
      const [updated] = await db
        .update(schema.gameEntries)
        .set({
          ...(body.gameId !== undefined ? { gameId: Number(body.gameId) } : {}),
          ...(body.platformId !== undefined
            ? { platformId: body.platformId ? Number(body.platformId) : null }
            : {}),
          ...(body.purchaseDate !== undefined
            ? { purchaseDate: body.purchaseDate ? String(body.purchaseDate) : null }
            : {}),
          ...(body.price !== undefined ? { price: toPrice(body.price) } : {}),
          ...(body.storeId !== undefined
            ? { storeId: body.storeId ? Number(body.storeId) : null }
            : {}),
          ...(body.marketId !== undefined
            ? { marketId: body.marketId ? Number(body.marketId) : null }
            : {}),
          ...(body.conditionId !== undefined
            ? { conditionId: body.conditionId ? Number(body.conditionId) : null }
            : {}),
          ...(body.ownershipType !== undefined
            ? { ownershipType: String(body.ownershipType) }
            : {}),
          ...(body.isSpecialEdition !== undefined
            ? { isSpecialEdition: Boolean(body.isSpecialEdition) }
            : {}),
          ...(body.isFamilyShared !== undefined
            ? { isFamilyShared: Boolean(body.isFamilyShared) }
            : {}),
          ...(body.barcode !== undefined
            ? { barcode: body.barcode ? String(body.barcode) : null }
            : {}),
          ...(body.notes !== undefined ? { notes: body.notes ? String(body.notes) : null } : {}),
          ...(body.imageUrl !== undefined
            ? { imageUrl: body.imageUrl ? String(body.imageUrl) : null }
            : {}),
        })
        .where(and(eq(schema.gameEntries.id, itemId), eq(schema.gameEntries.userId, jwtUser.id)))
        .returning();
      if (!updated) return reply.status(404).send({ error: 'Item not found' });
      return { ...updated, price: updated.price ? Number(updated.price) : null };
    }

    if (category === 'platforms') {
      const [updated] = await db
        .update(schema.platformEntries)
        .set({
          ...(body.platformId !== undefined
            ? { platformId: body.platformId ? Number(body.platformId) : null }
            : {}),
          ...(body.purchaseDate !== undefined
            ? { purchaseDate: body.purchaseDate ? String(body.purchaseDate) : null }
            : {}),
          ...(body.price !== undefined ? { price: toPrice(body.price) } : {}),
          ...(body.storeId !== undefined
            ? { storeId: body.storeId ? Number(body.storeId) : null }
            : {}),
          ...(body.conditionId !== undefined
            ? { conditionId: body.conditionId ? Number(body.conditionId) : null }
            : {}),
          ...(body.notes !== undefined ? { notes: body.notes ? String(body.notes) : null } : {}),
          ...(body.imageUrl !== undefined
            ? { imageUrl: body.imageUrl ? String(body.imageUrl) : null }
            : {}),
        })
        .where(
          and(eq(schema.platformEntries.id, itemId), eq(schema.platformEntries.userId, jwtUser.id))
        )
        .returning();
      if (!updated) return reply.status(404).send({ error: 'Item not found' });
      return updated;
    }

    if (category === 'controllers') {
      const [updated] = await db
        .update(schema.controllerEntries)
        .set({
          ...(body.platformId !== undefined
            ? { platformId: body.platformId ? Number(body.platformId) : null }
            : {}),
          ...(body.includedWithConsole !== undefined
            ? { includedWithConsole: Boolean(body.includedWithConsole) }
            : {}),
          ...(body.description !== undefined
            ? { description: body.description ? String(body.description) : null }
            : {}),
          ...(body.purchaseDate !== undefined
            ? { purchaseDate: body.purchaseDate ? String(body.purchaseDate) : null }
            : {}),
          ...(body.price !== undefined ? { price: toPrice(body.price) } : {}),
          ...(body.storeId !== undefined
            ? { storeId: body.storeId ? Number(body.storeId) : null }
            : {}),
          ...(body.conditionId !== undefined
            ? { conditionId: body.conditionId ? Number(body.conditionId) : null }
            : {}),
          ...(body.imageUrl !== undefined
            ? { imageUrl: body.imageUrl ? String(body.imageUrl) : null }
            : {}),
        })
        .where(
          and(
            eq(schema.controllerEntries.id, itemId),
            eq(schema.controllerEntries.userId, jwtUser.id)
          )
        )
        .returning();
      if (!updated) return reply.status(404).send({ error: 'Item not found' });
      return updated;
    }

    if (category === 'accessories') {
      const [updated] = await db
        .update(schema.accessoryEntries)
        .set({
          ...(body.platformId !== undefined
            ? { platformId: body.platformId ? Number(body.platformId) : null }
            : {}),
          ...(body.includedWithConsole !== undefined
            ? { includedWithConsole: Boolean(body.includedWithConsole) }
            : {}),
          ...(body.description !== undefined
            ? { description: body.description ? String(body.description) : null }
            : {}),
          ...(body.purchaseDate !== undefined
            ? { purchaseDate: body.purchaseDate ? String(body.purchaseDate) : null }
            : {}),
          ...(body.price !== undefined ? { price: toPrice(body.price) } : {}),
          ...(body.storeId !== undefined
            ? { storeId: body.storeId ? Number(body.storeId) : null }
            : {}),
          ...(body.conditionId !== undefined
            ? { conditionId: body.conditionId ? Number(body.conditionId) : null }
            : {}),
          ...(body.details !== undefined
            ? { details: body.details ? String(body.details) : null }
            : {}),
          ...(body.imageUrl !== undefined
            ? { imageUrl: body.imageUrl ? String(body.imageUrl) : null }
            : {}),
        })
        .where(
          and(
            eq(schema.accessoryEntries.id, itemId),
            eq(schema.accessoryEntries.userId, jwtUser.id)
          )
        )
        .returning();
      if (!updated) return reply.status(404).send({ error: 'Item not found' });
      return updated;
    }

    if (category === 'emulation-consoles') {
      const [updated] = await db
        .update(schema.emulationConsoleEntries)
        .set({
          ...(body.name !== undefined ? { name: String(body.name) } : {}),
          ...(body.purchaseDate !== undefined
            ? { purchaseDate: body.purchaseDate ? String(body.purchaseDate) : null }
            : {}),
          ...(body.price !== undefined ? { price: toPrice(body.price) } : {}),
          ...(body.storeId !== undefined
            ? { storeId: body.storeId ? Number(body.storeId) : null }
            : {}),
          ...(body.imageUrl !== undefined
            ? { imageUrl: body.imageUrl ? String(body.imageUrl) : null }
            : {}),
        })
        .where(
          and(
            eq(schema.emulationConsoleEntries.id, itemId),
            eq(schema.emulationConsoleEntries.userId, jwtUser.id)
          )
        )
        .returning();
      if (!updated) return reply.status(404).send({ error: 'Item not found' });
      return updated;
    }

    if (category === 'nfc-figures') {
      const [updated] = await db
        .update(schema.nfcFigureEntries)
        .set({
          ...(body.typeId !== undefined
            ? { typeId: body.typeId ? Number(body.typeId) : null }
            : {}),
          ...(body.name !== undefined ? { name: String(body.name) } : {}),
          ...(body.seriesId !== undefined
            ? { seriesId: body.seriesId ? Number(body.seriesId) : null }
            : {}),
          ...(body.gameId !== undefined
            ? { gameId: body.gameId ? Number(body.gameId) : null }
            : {}),
          ...(body.purchaseDate !== undefined
            ? { purchaseDate: body.purchaseDate ? String(body.purchaseDate) : null }
            : {}),
          ...(body.price !== undefined ? { price: toPrice(body.price) } : {}),
          ...(body.storeId !== undefined
            ? { storeId: body.storeId ? Number(body.storeId) : null }
            : {}),
          ...(body.isFamilyShared !== undefined
            ? { isFamilyShared: Boolean(body.isFamilyShared) }
            : {}),
          ...(body.details !== undefined
            ? { details: body.details ? String(body.details) : null }
            : {}),
          ...(body.imageUrl !== undefined
            ? { imageUrl: body.imageUrl ? String(body.imageUrl) : null }
            : {}),
        })
        .where(
          and(
            eq(schema.nfcFigureEntries.id, itemId),
            eq(schema.nfcFigureEntries.userId, jwtUser.id)
          )
        )
        .returning();
      if (!updated) return reply.status(404).send({ error: 'Item not found' });
      return updated;
    }

    if (category === 'steelbooks') {
      const [updated] = await db
        .update(schema.steelbookEntries)
        .set({
          ...(body.gameId !== undefined
            ? { gameId: body.gameId ? Number(body.gameId) : null }
            : {}),
          ...(body.platformId !== undefined
            ? { platformId: body.platformId ? Number(body.platformId) : null }
            : {}),
          ...(body.purchaseDate !== undefined
            ? { purchaseDate: body.purchaseDate ? String(body.purchaseDate) : null }
            : {}),
          ...(body.price !== undefined ? { price: toPrice(body.price) } : {}),
          ...(body.storeId !== undefined
            ? { storeId: body.storeId ? Number(body.storeId) : null }
            : {}),
          ...(body.includedWithGame !== undefined
            ? { includedWithGame: Boolean(body.includedWithGame) }
            : {}),
          ...(body.details !== undefined
            ? { details: body.details ? String(body.details) : null }
            : {}),
          ...(body.imageUrl !== undefined
            ? { imageUrl: body.imageUrl ? String(body.imageUrl) : null }
            : {}),
        })
        .where(
          and(
            eq(schema.steelbookEntries.id, itemId),
            eq(schema.steelbookEntries.userId, jwtUser.id)
          )
        )
        .returning();
      if (!updated) return reply.status(404).send({ error: 'Item not found' });
      return updated;
    }

    if (category === 'guides') {
      const [updated] = await db
        .update(schema.guideEntries)
        .set({
          ...(body.gameId !== undefined
            ? { gameId: body.gameId ? Number(body.gameId) : null }
            : {}),
          ...(body.languageRaw !== undefined
            ? { languageRaw: body.languageRaw ? String(body.languageRaw) : null }
            : {}),
          ...(body.languageCode !== undefined
            ? { languageCode: body.languageCode ? String(body.languageCode) : null }
            : {}),
          ...(body.purchaseDate !== undefined
            ? { purchaseDate: body.purchaseDate ? String(body.purchaseDate) : null }
            : {}),
          ...(body.price !== undefined ? { price: toPrice(body.price) } : {}),
          ...(body.storeId !== undefined
            ? { storeId: body.storeId ? Number(body.storeId) : null }
            : {}),
          ...(body.details !== undefined
            ? { details: body.details ? String(body.details) : null }
            : {}),
          ...(body.imageUrl !== undefined
            ? { imageUrl: body.imageUrl ? String(body.imageUrl) : null }
            : {}),
        })
        .where(
          and(eq(schema.guideEntries.id, itemId), eq(schema.guideEntries.userId, jwtUser.id))
        )
        .returning();
      if (!updated) return reply.status(404).send({ error: 'Item not found' });
      return updated;
    }

    if (category === 'artbooks') {
      const [updated] = await db
        .update(schema.artbookEntries)
        .set({
          ...(body.title !== undefined ? { title: String(body.title) } : {}),
          ...(body.gameId !== undefined
            ? { gameId: body.gameId ? Number(body.gameId) : null }
            : {}),
          ...(body.purchaseDate !== undefined
            ? { purchaseDate: body.purchaseDate ? String(body.purchaseDate) : null }
            : {}),
          ...(body.price !== undefined ? { price: toPrice(body.price) } : {}),
          ...(body.storeId !== undefined
            ? { storeId: body.storeId ? Number(body.storeId) : null }
            : {}),
          ...(body.details !== undefined
            ? { details: body.details ? String(body.details) : null }
            : {}),
          ...(body.imageUrl !== undefined
            ? { imageUrl: body.imageUrl ? String(body.imageUrl) : null }
            : {}),
        })
        .where(
          and(eq(schema.artbookEntries.id, itemId), eq(schema.artbookEntries.userId, jwtUser.id))
        )
        .returning();
      if (!updated) return reply.status(404).send({ error: 'Item not found' });
      return updated;
    }

    if (category === 'wishlist') {
      const [updated] = await db
        .update(schema.wishlistItems)
        .set({
          ...(body.gameId !== undefined
            ? { gameId: body.gameId ? Number(body.gameId) : null }
            : {}),
          ...(body.platformId !== undefined
            ? { platformId: body.platformId ? Number(body.platformId) : null }
            : {}),
          ...(body.marketId !== undefined
            ? { marketId: body.marketId ? Number(body.marketId) : null }
            : {}),
          ...(body.targetPrice !== undefined ? { targetPrice: toPrice(body.targetPrice) } : {}),
          ...(body.notes !== undefined ? { notes: body.notes ? String(body.notes) : null } : {}),
          ...(body.imageUrl !== undefined
            ? { imageUrl: body.imageUrl ? String(body.imageUrl) : null }
            : {}),
        })
        .where(
          and(eq(schema.wishlistItems.id, itemId), eq(schema.wishlistItems.userId, jwtUser.id))
        )
        .returning();
      if (!updated) return reply.status(404).send({ error: 'Item not found' });
      return updated;
    }

    return reply.status(400).send({ error: `Unsupported category: ${category}` });
  });

  // Delete an item from any category
  app.delete('/api/v1/collection/:category/:id', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const { category, id } = request.params as { category: string; id: string };
    const itemId = Number(id);
    const db = await getDb();

    const tableByCategory: Record<string, typeof schema.gameEntries | typeof schema.wishlistItems> = {
      games: schema.gameEntries,
      platforms: schema.platformEntries as unknown as typeof schema.gameEntries,
      controllers: schema.controllerEntries as unknown as typeof schema.gameEntries,
      accessories: schema.accessoryEntries as unknown as typeof schema.gameEntries,
      'emulation-consoles': schema.emulationConsoleEntries as unknown as typeof schema.gameEntries,
      'nfc-figures': schema.nfcFigureEntries as unknown as typeof schema.gameEntries,
      steelbooks: schema.steelbookEntries as unknown as typeof schema.gameEntries,
      guides: schema.guideEntries as unknown as typeof schema.gameEntries,
      artbooks: schema.artbookEntries as unknown as typeof schema.gameEntries,
      wishlist: schema.wishlistItems,
    };

    const targetTable = tableByCategory[category];
    if (!targetTable) {
      return reply.status(400).send({ error: `Unsupported category: ${category}` });
    }

    await db
      .delete(targetTable)
      .where(and(eq(targetTable.id, itemId), eq(targetTable.userId, jwtUser.id)));
    bumpDataVersion();
    return { deleted: true, id: itemId };
  });

  // ============================================================================
  // BACKLOG & PLAYLOG TRACKER ENDPOINTS (/api/v1/playlogs)
  // ============================================================================
  app.get('/api/v1/playlogs', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const db = await getDb();
    const list = await db
      .select()
      .from(schema.gamePlaylogs)
      .where(eq(schema.gamePlaylogs.userId, jwtUser.id));

    return {
      items: list.map((p) => ({
        ...p,
        hoursPlayed: p.hoursPlayed !== null ? Number(p.hoursPlayed) : null,
        score: p.score !== null ? Number(p.score) : null,
      })),
    };
  });

  app.post('/api/v1/playlogs', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const parsed = CreateGamePlaylogSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid playlog payload', details: parsed.error.flatten() });
    }
    const db = await getDb();
    const d = parsed.data;

    // Place newly logged game at the top of its status list (min sortOrder - 1)
    const sameStatus = await db
      .select({ sortOrder: schema.gamePlaylogs.sortOrder })
      .from(schema.gamePlaylogs)
      .where(
        and(eq(schema.gamePlaylogs.userId, jwtUser.id), eq(schema.gamePlaylogs.status, d.status))
      );
    const minOrder = sameStatus.reduce((min, r) => Math.min(min, r.sortOrder), 0);

    const [created] = await db
      .insert(schema.gamePlaylogs)
      .values({
        userId: jwtUser.id,
        gameId: d.gameId,
        platformId: d.platformId ?? null,
        status: d.status,
        addedDate: d.addedDate || null,
        startedDate: d.startedDate || null,
        finishedDate: d.finishedDate || null,
        hoursPlayed: d.hoursPlayed !== undefined && d.hoursPlayed !== null ? d.hoursPlayed.toFixed(1) : null,
        score: d.score !== undefined && d.score !== null ? d.score.toFixed(1) : null,
        comments: d.comments || null,
        sortOrder: minOrder - 1,
      })
      .returning();

    return reply.status(201).send({
      ...created,
      hoursPlayed: created.hoursPlayed !== null ? Number(created.hoursPlayed) : null,
      score: created.score !== null ? Number(created.score) : null,
    });
  });

  app.post('/api/v1/playlogs/reorder', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const body = request.body as { orderedIds?: number[] };
    const orderedIds = Array.isArray(body.orderedIds) ? body.orderedIds.map(Number) : [];
    if (orderedIds.length === 0) {
      return reply.status(400).send({ error: 'orderedIds array is required' });
    }

    const db = await getDb();
    await db.transaction(async (tx) => {
      for (let idx = 0; idx < orderedIds.length; idx++) {
        await tx
          .update(schema.gamePlaylogs)
          .set({ sortOrder: idx, updatedAt: new Date() })
          .where(
            and(
              eq(schema.gamePlaylogs.id, orderedIds[idx]),
              eq(schema.gamePlaylogs.userId, jwtUser.id)
            )
          );
      }
    });

    return { reordered: orderedIds.length };
  });

  app.patch('/api/v1/playlogs/:id', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const { id } = request.params as { id: string };
    const playlogId = Number(id);
    const body = request.body as Record<string, unknown>;
    const db = await getDb();

    const [existing] = await db
      .select()
      .from(schema.gamePlaylogs)
      .where(
        and(eq(schema.gamePlaylogs.id, playlogId), eq(schema.gamePlaylogs.userId, jwtUser.id))
      );
    if (!existing) return reply.status(404).send({ error: 'Playlog not found' });

    let nextSortOrder: number | undefined;
    if (body.status !== undefined && String(body.status) !== existing.status) {
      const sameStatus = await db
        .select({ sortOrder: schema.gamePlaylogs.sortOrder })
        .from(schema.gamePlaylogs)
        .where(
          and(
            eq(schema.gamePlaylogs.userId, jwtUser.id),
            eq(schema.gamePlaylogs.status, String(body.status))
          )
        );
      const minOrder = sameStatus.reduce((min, r) => Math.min(min, r.sortOrder), 0);
      nextSortOrder = minOrder - 1;
    }

    const toFixedOne = (val: unknown): string | null =>
      val !== undefined && val !== null && val !== '' ? Number(val).toFixed(1) : null;

    const [updated] = await db
      .update(schema.gamePlaylogs)
      .set({
        ...(body.gameId !== undefined ? { gameId: Number(body.gameId) } : {}),
        ...(body.platformId !== undefined
          ? { platformId: body.platformId ? Number(body.platformId) : null }
          : {}),
        ...(body.status !== undefined ? { status: String(body.status) } : {}),
        ...(nextSortOrder !== undefined ? { sortOrder: nextSortOrder } : {}),
        ...(body.addedDate !== undefined
          ? { addedDate: body.addedDate ? String(body.addedDate) : null }
          : {}),
        ...(body.startedDate !== undefined
          ? { startedDate: body.startedDate ? String(body.startedDate) : null }
          : {}),
        ...(body.finishedDate !== undefined
          ? { finishedDate: body.finishedDate ? String(body.finishedDate) : null }
          : {}),
        ...(body.hoursPlayed !== undefined ? { hoursPlayed: toFixedOne(body.hoursPlayed) } : {}),
        ...(body.score !== undefined ? { score: toFixedOne(body.score) } : {}),
        ...(body.comments !== undefined
          ? { comments: body.comments ? String(body.comments) : null }
          : {}),
        updatedAt: new Date(),
      })
      .where(
        and(eq(schema.gamePlaylogs.id, playlogId), eq(schema.gamePlaylogs.userId, jwtUser.id))
      )
      .returning();

    if (!updated) return reply.status(404).send({ error: 'Playlog not found' });
    return {
      ...updated,
      hoursPlayed: updated.hoursPlayed !== null ? Number(updated.hoursPlayed) : null,
      score: updated.score !== null ? Number(updated.score) : null,
    };
  });

  app.delete('/api/v1/playlogs/:id', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const { id } = request.params as { id: string };
    const playlogId = Number(id);
    const db = await getDb();
    await db
      .delete(schema.gamePlaylogs)
      .where(
        and(eq(schema.gamePlaylogs.id, playlogId), eq(schema.gamePlaylogs.userId, jwtUser.id))
      );
    return { deleted: true, id: playlogId };
  });

  // ============================================================================
  // HALL OF FAME ENDPOINTS (/api/v1/hall-of-fame)
  // ============================================================================
  app.get('/api/v1/hall-of-fame', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const db = await getDb();
    const rows = await db
      .select()
      .from(schema.hallOfFame)
      .where(eq(schema.hallOfFame.userId, jwtUser.id));
    rows.sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
    return { items: rows };
  });

  app.post('/api/v1/hall-of-fame', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const parsed = CreateHallOfFameSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .status(400)
        .send({ error: 'Invalid hall of fame entry', details: parsed.error.flatten() });
    }
    const d = parsed.data;
    const db = await getDb();
    const existing = await db
      .select()
      .from(schema.hallOfFame)
      .where(
        and(
          eq(schema.hallOfFame.userId, jwtUser.id),
          eq(schema.hallOfFame.gameEntryId, d.gameEntryId)
        )
      );
    if (existing.length > 0) {
      const [updated] = await db
        .update(schema.hallOfFame)
        .set({
          reason: d.reason !== undefined ? (d.reason?.trim() || null) : existing[0].reason,
          updatedAt: new Date(),
        })
        .where(eq(schema.hallOfFame.id, existing[0].id))
        .returning();
      return updated;
    }

    const allRows = await db
      .select({ sortOrder: schema.hallOfFame.sortOrder })
      .from(schema.hallOfFame)
      .where(eq(schema.hallOfFame.userId, jwtUser.id));
    const maxOrder = allRows.reduce((max, r) => Math.max(max, r.sortOrder), -1);

    const [created] = await db
      .insert(schema.hallOfFame)
      .values({
        userId: jwtUser.id,
        gameEntryId: d.gameEntryId,
        reason: d.reason?.trim() || null,
        sortOrder: maxOrder + 1,
      })
      .returning();
    return reply.status(201).send(created);
  });

  app.patch('/api/v1/hall-of-fame/:id', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const { id } = request.params as { id: string };
    const hofId = Number(id);
    const body = request.body as Record<string, unknown>;
    const db = await getDb();

    const [updated] = await db
      .update(schema.hallOfFame)
      .set({
        ...(body.gameEntryId !== undefined ? { gameEntryId: Number(body.gameEntryId) } : {}),
        ...(body.reason !== undefined
          ? { reason: body.reason ? String(body.reason).trim() : null }
          : {}),
        updatedAt: new Date(),
      })
      .where(
        and(eq(schema.hallOfFame.id, hofId), eq(schema.hallOfFame.userId, jwtUser.id))
      )
      .returning();

    if (!updated) return reply.status(404).send({ error: 'Hall of Fame entry not found' });
    return updated;
  });

  app.post('/api/v1/hall-of-fame/reorder', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const body = request.body as { orderedIds?: number[] };
    const orderedIds = Array.isArray(body.orderedIds) ? body.orderedIds.map(Number) : [];
    if (orderedIds.length === 0) {
      return reply.status(400).send({ error: 'orderedIds array is required' });
    }
    const db = await getDb();
    await db.transaction(async (tx) => {
      for (let idx = 0; idx < orderedIds.length; idx++) {
        await tx
          .update(schema.hallOfFame)
          .set({ sortOrder: idx, updatedAt: new Date() })
          .where(
            and(
              eq(schema.hallOfFame.id, orderedIds[idx]),
              eq(schema.hallOfFame.userId, jwtUser.id)
            )
          );
      }
    });
    return { reordered: orderedIds.length };
  });

  app.delete('/api/v1/hall-of-fame/:id', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const { id } = request.params as { id: string };
    const hofId = Number(id);
    const db = await getDb();
    await db
      .delete(schema.hallOfFame)
      .where(
        and(eq(schema.hallOfFame.id, hofId), eq(schema.hallOfFame.userId, jwtUser.id))
      );
    return { deleted: true, id: hofId };
  });
}
