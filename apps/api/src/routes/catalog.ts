import type { FastifyInstance } from 'fastify';
import { eq, and, or, isNull } from 'drizzle-orm';
import {
  CreateCatalogGameSchema,
  UserGameOverrideSchema,
  type LocalizedTitles,
} from '@videogames-db/shared';
import { getDb } from '../db/client.js';
import * as schema from '../db/schema.js';
import { authenticateOrDefault } from './auth.js';
import { deleteCachedFilesByPrefix } from './metadata.js';
import { cacheCoverImageToDisk, deleteCachedCoverFromDisk } from './metadata.js';

export function resolveEffectiveGame(
  game: typeof schema.games.$inferSelect,
  override?: typeof schema.userGameOverrides.$inferSelect | null,
  locale: 'es' | 'en' = 'es'
) {
  const mergedLocalized: LocalizedTitles = {
    ...(game.localizedTitles ?? {}),
    ...(override?.localizedTitles ?? {}),
  };
  const baseTitle = override?.title ?? mergedLocalized[locale] ?? game.title;
  return {
    id: game.id,
    title: baseTitle,
    canonicalTitle: game.title,
    localizedTitles: mergedLocalized,
    shortCode: override?.shortCode ?? game.shortCode,
    originalPlatformId: override?.originalPlatformId ?? game.originalPlatformId,
    genreId: override?.genreId ?? game.genreId,
    releaseDateJp: override?.releaseDateJp ?? game.releaseDateJp,
    releaseDateUs: override?.releaseDateUs ?? game.releaseDateUs,
    releaseDateEu: override?.releaseDateEu ?? game.releaseDateEu,
    companyId: override?.companyId ?? game.companyId,
    developerId: override?.developerId ?? game.developerId,
    seriesId: override?.seriesId ?? game.seriesId,
    igdbId: game.igdbId,
    coverUrl: override?.coverUrl ?? game.coverUrl,
    isPrivate: game.isPrivate,
    hasUserOverride: Boolean(override),
  };
}

export async function registerCatalogRoutes(app: FastifyInstance) {
  // Get all localized lookups (platforms, genres, conditions, markets, stores, companies, developers, series, NFC)
  app.get('/api/v1/catalog/lookups', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const query = request.query as { locale?: string };
    const locale: 'es' | 'en' = query.locale === 'en' ? 'en' : 'es';
    const db = await getDb();

    const [
      platformsList,
      genresList,
      conditionsList,
      marketsList,
      storesList,
      companiesList,
      developersList,
      seriesList,
      nfcTypesList,
      nfcSeriesList,
    ] = await Promise.all([
      db.select().from(schema.platforms),
      db.select().from(schema.genres),
      db.select().from(schema.conditions),
      db.select().from(schema.markets),
      db
        .select()
        .from(schema.stores)
        .where(or(isNull(schema.stores.createdByUserId), eq(schema.stores.createdByUserId, jwtUser.id))),
      db.select().from(schema.companies),
      db.select().from(schema.developers),
      db.select().from(schema.series),
      db.select().from(schema.nfcFigureTypes),
      db.select().from(schema.nfcFigureSeries),
    ]);

    return {
      locale,
      platforms: platformsList,
      genres: genresList.map((g) => ({
        ...g,
        name: locale === 'en' ? g.nameEn : g.nameEs,
      })),
      conditions: conditionsList.map((c) => ({
        ...c,
        name: locale === 'en' ? c.nameEn : c.nameEs,
      })),
      markets: marketsList.map((m) => ({
        ...m,
        name: locale === 'en' ? m.nameEn : m.nameEs,
      })),
      stores: storesList,
      companies: companiesList,
      developers: developersList,
      series: seriesList,
      nfcFigureTypes: nfcTypesList,
      nfcFigureSeries: nfcSeriesList,
    };
  });

  // Search / list catalog games with Hybrid Per-User Overrides applied
  app.get('/api/v1/catalog/games', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const query = request.query as {
      q?: string;
      platformId?: string;
      genreId?: string;
      seriesId?: string;
      locale?: string;
      limit?: string;
    };
    const locale: 'es' | 'en' = query.locale === 'en' ? 'en' : 'es';
    const limit = Math.min(Number(query.limit ?? 200), 3000);
    const searchQ = (query.q ?? '').trim().toLowerCase();

    const db = await getDb();
    const [allGames, userOverrides] = await Promise.all([
      db
        .select()
        .from(schema.games)
        .where(
          or(
            eq(schema.games.isPrivate, false),
            eq(schema.games.createdByUserId, jwtUser.id)
          )
        ),
      db
        .select()
        .from(schema.userGameOverrides)
        .where(eq(schema.userGameOverrides.userId, jwtUser.id)),
    ]);

    const overrideMap = new Map(userOverrides.map((o) => [o.gameId, o]));
    let resolved = allGames.map((g) => resolveEffectiveGame(g, overrideMap.get(g.id), locale));

    if (query.platformId) {
      const pid = Number(query.platformId);
      resolved = resolved.filter((g) => g.originalPlatformId === pid);
    }
    if (query.genreId) {
      const gid = Number(query.genreId);
      resolved = resolved.filter((g) => g.genreId === gid);
    }
    if (query.seriesId) {
      const sid = Number(query.seriesId);
      resolved = resolved.filter((g) => g.seriesId === sid);
    }
    if (searchQ) {
      resolved = resolved.filter((g) => {
        const inTitle = g.title.toLowerCase().includes(searchQ);
        const inCanonical = g.canonicalTitle.toLowerCase().includes(searchQ);
        const inShort = g.shortCode?.toLowerCase().includes(searchQ) ?? false;
        const inEs = g.localizedTitles?.es?.toLowerCase().includes(searchQ) ?? false;
        const inEn = g.localizedTitles?.en?.toLowerCase().includes(searchQ) ?? false;
        const inJa = g.localizedTitles?.ja?.toLowerCase().includes(searchQ) ?? false;
        const inAliases =
          g.localizedTitles?.aliases?.some((a) => a.toLowerCase().includes(searchQ)) ?? false;
        return inTitle || inCanonical || inShort || inEs || inEn || inJa || inAliases;
      });
    }

    return {
      total: resolved.length,
      items: resolved.slice(0, limit),
    };
  });

  // Create a new catalog game (global or private)
  app.post('/api/v1/catalog/games', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const parsed = CreateCatalogGameSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid catalog game', details: parsed.error.flatten() });
    }

    const db = await getDb();
    const data = parsed.data;
    const localizedTitles: LocalizedTitles = {
      es: data.localizedTitles?.es ?? data.title,
      en: data.localizedTitles?.en ?? data.title,
      ...(data.localizedTitles?.ja ? { ja: data.localizedTitles.ja } : {}),
      ...(data.localizedTitles?.aliases ? { aliases: data.localizedTitles.aliases } : {}),
    };

    const [created] = await db
      .insert(schema.games)
      .values({
        title: data.title,
        localizedTitles,
        shortCode: data.shortCode ?? null,
        originalPlatformId: data.originalPlatformId ?? null,
        genreId: data.genreId ?? null,
        releaseDateJp: data.releaseDateJp ?? null,
        releaseDateUs: data.releaseDateUs ?? null,
        releaseDateEu: data.releaseDateEu ?? null,
        companyId: data.companyId ?? null,
        developerId: data.developerId ?? null,
        seriesId: data.seriesId ?? null,
        igdbId: data.igdbId ?? null,
        coverUrl: data.coverUrl ?? null,
        createdByUserId: jwtUser.id,
        isPrivate: data.isPrivate ?? false,
      })
      .returning();

    if (created.coverUrl) {
      await cacheCoverImageToDisk(created.id, created.coverUrl);
    }

    return reply.status(201).send(resolveEffectiveGame(created, null, 'es'));
  });

  // Create or update a per-user override for a shared catalog game
  app.put('/api/v1/catalog/games/:id/override', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const params = request.params as { id: string };
    const gameId = Number(params.id);

    const parsed = UserGameOverrideSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid override payload', details: parsed.error.flatten() });
    }

    const db = await getDb();
    const [game] = await db.select().from(schema.games).where(eq(schema.games.id, gameId));
    if (!game) {
      return reply.status(404).send({ error: 'Catalog game not found' });
    }

    const existing = await db
      .select()
      .from(schema.userGameOverrides)
      .where(
        and(
          eq(schema.userGameOverrides.userId, jwtUser.id),
          eq(schema.userGameOverrides.gameId, gameId)
        )
      );

    let savedOverride: typeof schema.userGameOverrides.$inferSelect;
    if (existing.length > 0) {
      const [updated] = await db
        .update(schema.userGameOverrides)
        .set({
          ...parsed.data,
          updatedAt: new Date(),
        })
        .where(eq(schema.userGameOverrides.id, existing[0].id))
        .returning();
      savedOverride = updated;
    } else {
      const [inserted] = await db
        .insert(schema.userGameOverrides)
        .values({
          userId: jwtUser.id,
          gameId,
          ...parsed.data,
        })
        .returning();
      savedOverride = inserted;
    }

    if (parsed.data.coverUrl !== undefined && parsed.data.coverUrl !== game.coverUrl) {
      await db
        .update(schema.games)
        .set({ coverUrl: parsed.data.coverUrl })
        .where(eq(schema.games.id, gameId));
      if (parsed.data.coverUrl) {
        void cacheCoverImageToDisk(gameId, parsed.data.coverUrl).catch(() => {});
      } else {
        await deleteCachedCoverFromDisk(gameId);
      }
    }

    return resolveEffectiveGame(
      {
        ...game,
        ...(parsed.data.coverUrl !== undefined ? { coverUrl: parsed.data.coverUrl } : {}),
      },
      savedOverride,
      'es'
    );
  });

  // Create a new Platform in the catalog (with 3 regional release dates: JP, US, EU)
  app.post('/api/v1/catalog/platforms', async (request, reply) => {
    await authenticateOrDefault(request, reply);
    const body = request.body as {
      abbreviation?: string;
      name?: string;
      companyId?: number | null;
      releaseDateJp?: string | null;
      releaseDateUs?: string | null;
      releaseDateEu?: string | null;
      generation?: number | null;
    };
    if (!body.abbreviation?.trim() || !body.name?.trim()) {
      return reply.status(400).send({ error: 'Platform abbreviation and name are required' });
    }
    const db = await getDb();
    const [created] = await db
      .insert(schema.platforms)
      .values({
        abbreviation: body.abbreviation.trim(),
        name: body.name.trim(),
        companyId: body.companyId ? Number(body.companyId) : null,
        releaseDateJp: body.releaseDateJp || null,
        releaseDateUs: body.releaseDateUs || null,
        releaseDateEu: body.releaseDateEu || null,
        generation: body.generation !== undefined && body.generation !== null ? Number(body.generation) : null,
      })
      .returning();
    return reply.status(201).send(created);
  });

  // Update platform (name, abbreviation, company, generation, regional release dates JP / US / EU)
  app.patch('/api/v1/catalog/platforms/:id', async (request, reply) => {
    await authenticateOrDefault(request, reply);
    const params = request.params as { id: string };
    const platformId = Number(params.id);
    const body = request.body as {
      abbreviation?: string;
      name?: string;
      companyId?: number | null;
      releaseDateJp?: string | null;
      releaseDateUs?: string | null;
      releaseDateEu?: string | null;
      generation?: number | null;
    };

    const db = await getDb();
    const [updated] = await db
      .update(schema.platforms)
      .set({
        ...(body.abbreviation !== undefined ? { abbreviation: body.abbreviation.trim() } : {}),
        ...(body.name !== undefined ? { name: body.name.trim() } : {}),
        ...(body.companyId !== undefined ? { companyId: body.companyId } : {}),
        ...(body.releaseDateJp !== undefined ? { releaseDateJp: body.releaseDateJp } : {}),
        ...(body.releaseDateUs !== undefined ? { releaseDateUs: body.releaseDateUs } : {}),
        ...(body.releaseDateEu !== undefined ? { releaseDateEu: body.releaseDateEu } : {}),
        ...(body.generation !== undefined ? { generation: body.generation } : {}),
      })
      .where(eq(schema.platforms.id, platformId))
      .returning();

    if (!updated) {
      return reply.status(404).send({ error: 'Platform not found' });
    }
    return updated;
  });

  // Update Store
  app.patch('/api/v1/catalog/stores/:id', async (request, reply) => {
    await authenticateOrDefault(request, reply);
    const id = Number((request.params as { id: string }).id);
    const body = request.body as {
      name?: string;
      websiteUrl?: string | null;
      isDigital?: boolean;
    };
    const db = await getDb();
    const [updated] = await db
      .update(schema.stores)
      .set({
        ...(body.name !== undefined ? { name: body.name.trim() } : {}),
        ...(body.websiteUrl !== undefined ? { websiteUrl: body.websiteUrl?.trim() || null } : {}),
        ...(body.isDigital !== undefined ? { isDigital: Boolean(body.isDigital) } : {}),
      })
      .where(eq(schema.stores.id, id))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Store not found' });
    return updated;
  });

  // Update NFC Figure Type
  app.patch('/api/v1/catalog/nfc-types/:id', async (request, reply) => {
    await authenticateOrDefault(request, reply);
    const id = Number((request.params as { id: string }).id);
    const body = request.body as { name?: string; companyId?: number | null };
    const db = await getDb();
    const [updated] = await db
      .update(schema.nfcFigureTypes)
      .set({
        ...(body.name !== undefined ? { name: body.name.trim() } : {}),
        ...(body.companyId !== undefined ? { companyId: body.companyId } : {}),
      })
      .where(eq(schema.nfcFigureTypes.id, id))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'NFC Type not found' });
    return updated;
  });

  // Update NFC Figure Series
  app.patch('/api/v1/catalog/nfc-series/:id', async (request, reply) => {
    await authenticateOrDefault(request, reply);
    const id = Number((request.params as { id: string }).id);
    const body = request.body as { name?: string; typeId?: number | null; companyId?: number | null };
    const db = await getDb();
    const [updated] = await db
      .update(schema.nfcFigureSeries)
      .set({
        ...(body.name !== undefined ? { name: body.name.trim() } : {}),
        ...(body.typeId !== undefined ? { typeId: body.typeId } : {}),
        ...(body.companyId !== undefined ? { companyId: body.companyId } : {}),
      })
      .where(eq(schema.nfcFigureSeries.id, id))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'NFC Series not found' });
    return updated;
  });

  // Update Game Series / Franchise
  app.patch('/api/v1/catalog/series/:id', async (request, reply) => {
    await authenticateOrDefault(request, reply);
    const id = Number((request.params as { id: string }).id);
    const body = request.body as {
      name?: string;
      companyId?: number | null;
      developerId?: number | null;
    };
    const db = await getDb();
    const name = body.name?.trim();
    const [updated] = await db
      .update(schema.series)
      .set({
        ...(name ? { name, localizedNames: { es: name, en: name } } : {}),
        ...(body.companyId !== undefined ? { companyId: body.companyId } : {}),
        ...(body.developerId !== undefined ? { developerId: body.developerId } : {}),
      })
      .where(eq(schema.series.id, id))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Series not found' });
    return updated;
  });

  // Update Company / Publisher
  app.patch('/api/v1/catalog/companies/:id', async (request, reply) => {
    await authenticateOrDefault(request, reply);
    const id = Number((request.params as { id: string }).id);
    const body = request.body as { name?: string; websiteUrl?: string | null };
    const db = await getDb();
    const [updated] = await db
      .update(schema.companies)
      .set({
        ...(body.name !== undefined ? { name: body.name.trim() } : {}),
        ...(body.websiteUrl !== undefined ? { websiteUrl: body.websiteUrl?.trim() || null } : {}),
      })
      .where(eq(schema.companies.id, id))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Company not found' });
    return updated;
  });

  // Update Developer
  app.patch('/api/v1/catalog/developers/:id', async (request, reply) => {
    await authenticateOrDefault(request, reply);
    const id = Number((request.params as { id: string }).id);
    const body = request.body as { name?: string; websiteUrl?: string | null };
    const db = await getDb();
    const [updated] = await db
      .update(schema.developers)
      .set({
        ...(body.name !== undefined ? { name: body.name.trim() } : {}),
        ...(body.websiteUrl !== undefined ? { websiteUrl: body.websiteUrl?.trim() || null } : {}),
      })
      .where(eq(schema.developers.id, id))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Developer not found' });
    return updated;
  });

  // Create a new Bilingual Genre
  app.post('/api/v1/catalog/genres', async (request, reply) => {
    await authenticateOrDefault(request, reply);
    const body = request.body as { code?: string; nameEs?: string; nameEn?: string };
    const code = body.code?.trim() || body.nameEn?.trim() || body.nameEs?.trim();
    const nameEs = body.nameEs?.trim() || code;
    const nameEn = body.nameEn?.trim() || nameEs;
    if (!code || !nameEs || !nameEn) {
      return reply.status(400).send({ error: 'Genre code and bilingual names are required' });
    }
    const db = await getDb();
    const [created] = await db
      .insert(schema.genres)
      .values({
        code,
        nameEs,
        nameEn,
      })
      .returning();
    return reply.status(201).send(created);
  });

  // Update Genre
  app.patch('/api/v1/catalog/genres/:id', async (request, reply) => {
    await authenticateOrDefault(request, reply);
    const id = Number((request.params as { id: string }).id);
    const body = request.body as { code?: string; nameEs?: string; nameEn?: string };
    const db = await getDb();
    const [updated] = await db
      .update(schema.genres)
      .set({
        ...(body.code !== undefined ? { code: body.code.trim() } : {}),
        ...(body.nameEs !== undefined ? { nameEs: body.nameEs.trim() } : {}),
        ...(body.nameEn !== undefined ? { nameEn: body.nameEn.trim() } : {}),
      })
      .where(eq(schema.genres.id, id))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Genre not found' });
    return updated;
  });

  // Create a new Store in the catalog
  app.post('/api/v1/catalog/stores', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const body = request.body as {
      name?: string;
      websiteUrl?: string | null;
      isDigital?: boolean;
    };
    if (!body.name || !body.name.trim()) {
      return reply.status(400).send({ error: 'Store name is required' });
    }
    const db = await getDb();
    const [created] = await db
      .insert(schema.stores)
      .values({
        name: body.name.trim(),
        websiteUrl: body.websiteUrl?.trim() || null,
        isDigital: Boolean(body.isDigital),
        createdByUserId: jwtUser.id,
      })
      .returning();
    return reply.status(201).send(created);
  });

  // Create a new NFC Figure Type
  app.post('/api/v1/catalog/nfc-types', async (request, reply) => {
    await authenticateOrDefault(request, reply);
    const body = request.body as { name?: string; companyId?: number | null };
    if (!body.name || !body.name.trim()) {
      return reply.status(400).send({ error: 'NFC Type name is required' });
    }
    const db = await getDb();
    const [created] = await db
      .insert(schema.nfcFigureTypes)
      .values({
        name: body.name.trim(),
        companyId: body.companyId ? Number(body.companyId) : null,
      })
      .returning();
    return reply.status(201).send(created);
  });

  // Create a new NFC Figure Series
  app.post('/api/v1/catalog/nfc-series', async (request, reply) => {
    await authenticateOrDefault(request, reply);
    const body = request.body as { name?: string; typeId?: number | null; companyId?: number | null };
    if (!body.name || !body.name.trim()) {
      return reply.status(400).send({ error: 'NFC Series name is required' });
    }
    const db = await getDb();
    const [created] = await db
      .insert(schema.nfcFigureSeries)
      .values({
        name: body.name.trim(),
        typeId: body.typeId ? Number(body.typeId) : null,
        companyId: body.companyId ? Number(body.companyId) : null,
      })
      .returning();
    return reply.status(201).send(created);
  });

  // Create a new Game Series / Franchise
  app.post('/api/v1/catalog/series', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const body = request.body as { name?: string; companyId?: number | null; developerId?: number | null };
    if (!body.name || !body.name.trim()) {
      return reply.status(400).send({ error: 'Series name is required' });
    }
    const db = await getDb();
    const name = body.name.trim();
    const [created] = await db
      .insert(schema.series)
      .values({
        name,
        localizedNames: { es: name, en: name },
        companyId: body.companyId ? Number(body.companyId) : null,
        developerId: body.developerId ? Number(body.developerId) : null,
        createdByUserId: jwtUser.id,
      })
      .returning();
    return reply.status(201).send(created);
  });

  // Create a new Company / Publisher
  app.post('/api/v1/catalog/companies', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const body = request.body as { name?: string; websiteUrl?: string | null };
    if (!body.name || !body.name.trim()) {
      return reply.status(400).send({ error: 'Company name is required' });
    }
    const db = await getDb();
    const [created] = await db
      .insert(schema.companies)
      .values({
        name: body.name.trim(),
        websiteUrl: body.websiteUrl?.trim() || null,
        createdByUserId: jwtUser.id,
      })
      .returning();
    return reply.status(201).send(created);
  });

  // Create a new Developer
  app.post('/api/v1/catalog/developers', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const body = request.body as { name?: string; websiteUrl?: string | null };
    if (!body.name || !body.name.trim()) {
      return reply.status(400).send({ error: 'Developer name is required' });
    }
    const db = await getDb();
    const [created] = await db
      .insert(schema.developers)
      .values({
        name: body.name.trim(),
        websiteUrl: body.websiteUrl?.trim() || null,
        createdByUserId: jwtUser.id,
      })
      .returning();
    return reply.status(201).send(created);
  });

  // Delete a catalog game (fails with 409 if still referenced by collection/etc.)
  app.delete('/api/v1/catalog/games/:id', async (request, reply) => {
    await authenticateOrDefault(request, reply);
    const id = Number((request.params as { id: string }).id);
    if (!Number.isFinite(id) || id <= 0) {
      return reply.status(400).send({ error: 'Invalid game id' });
    }
    const db = await getDb();
    try {
      const deleted = await db
        .delete(schema.games)
        .where(eq(schema.games.id, id))
        .returning({ id: schema.games.id });
      if (deleted.length === 0) return reply.status(404).send({ error: 'Game not found' });
      await deleteCachedFilesByPrefix(`game-${id}`);
      return { deleted: true, id };
    } catch (err: unknown) {
      const pgErr = err as { code?: string };
      if (pgErr?.code === '23503') {
        return reply.status(409).send({
          error: 'Cannot delete: game is still referenced by collection items.',
        });
      }
      throw err;
    }
  });

  // Delete a catalog lookup entity (platforms, stores, companies, developers, series, nfc, genres)
  app.delete('/api/v1/catalog/:entitySlug/:id', async (request, reply) => {
    await authenticateOrDefault(request, reply);
    const { entitySlug, id: rawId } = request.params as { entitySlug: string; id: string };
    const id = Number(rawId);
    if (!Number.isFinite(id) || id <= 0) {
      return reply.status(400).send({ error: 'Invalid entity id' });
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const slugMap: Record<string, any> = {
      platforms: schema.platforms,
      stores: schema.stores,
      'nfc-types': schema.nfcFigureTypes,
      'nfc-series': schema.nfcFigureSeries,
      series: schema.series,
      companies: schema.companies,
      developers: schema.developers,
      genres: schema.genres,
    };
    const tbl = slugMap[entitySlug];
    if (!tbl) {
      return reply.status(400).send({ error: `Unsupported catalog entity: ${entitySlug}` });
    }
    const db = await getDb();
    try {
      const deleted = await db.delete(tbl).where(eq(tbl.id, id)).returning({ id: tbl.id });
      if (deleted.length === 0) return reply.status(404).send({ error: 'Entity not found' });
      return { deleted: true, id };
    } catch (err: unknown) {
      const pgErr = err as { code?: string };
      if (pgErr?.code === '23503') {
        return reply.status(409).send({
          error: 'Cannot delete: entity is still referenced by games or collection items.',
        });
      }
      throw err;
    }
  });
}
