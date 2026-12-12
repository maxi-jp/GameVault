import type { FastifyInstance } from 'fastify';
import { eq, and } from 'drizzle-orm';
import { CreateGamePlaylogSchema } from '@videogames-db/shared';
import { getDb } from '../db/client.js';
import * as schema from '../db/schema.js';
import { authenticateOrDefault } from './auth.js';

export async function registerPlaylogRoutes(app: FastifyInstance): Promise<void> {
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
      return reply
        .status(400)
        .send({ error: 'Invalid playlog payload', details: parsed.error.flatten() });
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
        hoursPlayed:
          d.hoursPlayed !== undefined && d.hoursPlayed !== null ? d.hoursPlayed.toFixed(1) : null,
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
}
