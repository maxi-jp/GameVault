import type { FastifyInstance } from 'fastify';
import { eq, and } from 'drizzle-orm';
import { CreateHallOfFameSchema } from '@videogames-db/shared';
import { getDb } from '../db/client.js';
import * as schema from '../db/schema.js';
import { authenticateOrDefault } from './auth.js';

export async function registerHallOfFameRoutes(app: FastifyInstance): Promise<void> {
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
