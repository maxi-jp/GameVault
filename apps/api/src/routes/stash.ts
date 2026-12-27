import type { FastifyInstance } from 'fastify';
import { eq, and, desc } from 'drizzle-orm';
import {
  CreateStashGameSchema,
  UpdateStashGameSchema,
  BulkCreateStashGamesSchema,
} from '@videogames-db/shared';
import { getDb } from '../db/client.js';
import * as schema from '../db/schema.js';
import { authenticateOrDefault } from './auth.js';

function normKey(title: string, storeId: number | null | undefined): string {
  const clean = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  return `${clean}::${storeId ?? ''}`;
}

export async function registerStashRoutes(app: FastifyInstance) {
  app.get('/api/v1/stash-games', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const db = await getDb();
    const rows = await db
      .select()
      .from(schema.stashGames)
      .where(eq(schema.stashGames.userId, jwtUser.id))
      .orderBy(desc(schema.stashGames.createdAt));

    return { items: rows };
  });

  app.post('/api/v1/stash-games', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const parsed = CreateStashGameSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Invalid stash game payload',
        details: parsed.error.flatten(),
      });
    }

    const d = parsed.data;
    const db = await getDb();
    const [created] = await db
      .insert(schema.stashGames)
      .values({
        userId: jwtUser.id,
        title: d.title.trim(),
        storeId: d.storeId ?? null,
        platformId: d.platformId ?? null,
        externalAppId: d.externalAppId ?? null,
        notes: d.notes?.trim() || null,
        addedDate: d.addedDate ?? null,
      })
      .returning();

    return reply.status(201).send(created);
  });

  app.post('/api/v1/stash-games/bulk', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const parsed = BulkCreateStashGamesSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Invalid bulk stash payload',
        details: parsed.error.flatten(),
      });
    }

    const db = await getDb();
    const existing = await db
      .select({
        title: schema.stashGames.title,
        storeId: schema.stashGames.storeId,
        externalAppId: schema.stashGames.externalAppId,
      })
      .from(schema.stashGames)
      .where(eq(schema.stashGames.userId, jwtUser.id));

    const existingKeys = new Set(existing.map((e) => normKey(e.title, e.storeId)));
    const existingAppIds = new Set(
      existing.map((e) => e.externalAppId).filter((id): id is number => id !== null)
    );

    const toInsert: Array<{
      userId: number;
      title: string;
      storeId: number | null;
      platformId: number | null;
      externalAppId: number | null;
      notes: string | null;
      addedDate: string | null;
    }> = [];

    let skipped = 0;
    for (const item of parsed.data.items) {
      const title = item.title.trim();
      const storeId = item.storeId ?? null;
      const appId = item.externalAppId ?? null;
      const key = normKey(title, storeId);
      if (existingKeys.has(key) || (appId !== null && existingAppIds.has(appId))) {
        skipped += 1;
        continue;
      }
      existingKeys.add(key);
      if (appId !== null) existingAppIds.add(appId);
      toInsert.push({
        userId: jwtUser.id,
        title,
        storeId,
        platformId: item.platformId ?? null,
        externalAppId: appId,
        notes: item.notes?.trim() || null,
        addedDate: item.addedDate ?? null,
      });
    }

    let created: (typeof schema.stashGames.$inferSelect)[] = [];
    if (toInsert.length > 0) {
      created = await db.insert(schema.stashGames).values(toInsert).returning();
    }

    return reply.status(201).send({
      createdCount: created.length,
      skippedCount: skipped,
      items: created,
    });
  });

  app.patch('/api/v1/stash-games/:id', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const { id } = request.params as { id: string };
    const itemId = Number(id);
    const parsed = UpdateStashGameSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Invalid stash game payload',
        details: parsed.error.flatten(),
      });
    }

    const d = parsed.data;
    const db = await getDb();
    const [updated] = await db
      .update(schema.stashGames)
      .set({
        ...(d.title !== undefined ? { title: d.title.trim() } : {}),
        ...(d.storeId !== undefined ? { storeId: d.storeId } : {}),
        ...(d.platformId !== undefined ? { platformId: d.platformId } : {}),
        ...(d.externalAppId !== undefined ? { externalAppId: d.externalAppId } : {}),
        ...(d.notes !== undefined ? { notes: d.notes?.trim() || null } : {}),
        ...(d.addedDate !== undefined ? { addedDate: d.addedDate } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(schema.stashGames.id, itemId), eq(schema.stashGames.userId, jwtUser.id)))
      .returning();

    if (!updated) {
      return reply.status(404).send({ error: 'Stash game not found' });
    }

    return updated;
  });

  app.delete('/api/v1/stash-games/:id', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const { id } = request.params as { id: string };
    const itemId = Number(id);
    const db = await getDb();

    const [deleted] = await db
      .delete(schema.stashGames)
      .where(and(eq(schema.stashGames.id, itemId), eq(schema.stashGames.userId, jwtUser.id)))
      .returning();

    if (!deleted) {
      return reply.status(404).send({ error: 'Stash game not found' });
    }

    return { deleted: true, id: itemId };
  });
}
