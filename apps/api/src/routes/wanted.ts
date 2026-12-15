import type { FastifyInstance } from 'fastify';
import { eq, and, desc } from 'drizzle-orm';
import { CreateWantedGameSchema, UpdateWantedGameSchema } from '@videogames-db/shared';
import { getDb } from '../db/client.js';
import * as schema from '../db/schema.js';
import { authenticateOrDefault } from './auth.js';

export async function registerWantedRoutes(app: FastifyInstance) {
  app.get('/api/v1/wanted-games', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const db = await getDb();
    const rows = await db
      .select()
      .from(schema.wantedGames)
      .where(eq(schema.wantedGames.userId, jwtUser.id))
      .orderBy(desc(schema.wantedGames.createdAt));

    return {
      items: rows.map((r) => ({
        ...r,
        maxPrice: r.maxPrice !== null ? Number(r.maxPrice) : null,
      })),
    };
  });

  app.post('/api/v1/wanted-games', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const parsed = CreateWantedGameSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Invalid wanted game payload',
        details: parsed.error.flatten(),
      });
    }

    const d = parsed.data;
    const db = await getDb();
    const [created] = await db
      .insert(schema.wantedGames)
      .values({
        userId: jwtUser.id,
        name: d.name.trim(),
        platformId: d.platformId ?? null,
        maxPrice:
          d.maxPrice !== undefined && d.maxPrice !== null ? d.maxPrice.toFixed(2) : null,
        gameId: d.gameId ?? null,
        purchasedGameEntryId: d.purchasedGameEntryId ?? null,
        addedDate: d.addedDate ?? null,
      })
      .returning();

    return reply.status(201).send({
      ...created,
      maxPrice: created.maxPrice !== null ? Number(created.maxPrice) : null,
    });
  });

  app.patch('/api/v1/wanted-games/:id', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const { id } = request.params as { id: string };
    const itemId = Number(id);
    const parsed = UpdateWantedGameSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Invalid wanted game payload',
        details: parsed.error.flatten(),
      });
    }

    const d = parsed.data;
    const db = await getDb();
    const [updated] = await db
      .update(schema.wantedGames)
      .set({
        ...(d.name !== undefined ? { name: d.name.trim() } : {}),
        ...(d.platformId !== undefined ? { platformId: d.platformId } : {}),
        ...(d.maxPrice !== undefined
          ? { maxPrice: d.maxPrice !== null ? d.maxPrice.toFixed(2) : null }
          : {}),
        ...(d.gameId !== undefined ? { gameId: d.gameId } : {}),
        ...(d.purchasedGameEntryId !== undefined
          ? { purchasedGameEntryId: d.purchasedGameEntryId }
          : {}),
        ...(d.addedDate !== undefined ? { addedDate: d.addedDate } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(schema.wantedGames.id, itemId), eq(schema.wantedGames.userId, jwtUser.id)))
      .returning();

    if (!updated) {
      return reply.status(404).send({ error: 'Wanted game not found' });
    }

    return {
      ...updated,
      maxPrice: updated.maxPrice !== null ? Number(updated.maxPrice) : null,
    };
  });

  app.delete('/api/v1/wanted-games/:id', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const { id } = request.params as { id: string };
    const itemId = Number(id);
    const db = await getDb();

    const [deleted] = await db
      .delete(schema.wantedGames)
      .where(and(eq(schema.wantedGames.id, itemId), eq(schema.wantedGames.userId, jwtUser.id)))
      .returning();

    if (!deleted) {
      return reply.status(404).send({ error: 'Wanted game not found' });
    }

    return { deleted: true, id: itemId };
  });
}
