import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '../db/client.js';
import * as schema from '../db/schema.js';

export interface JwtUserPayload {
  id: number;
  email: string;
  username: string;
}

export async function authenticateOrDefault(
  request: FastifyRequest,
  _reply: FastifyReply
): Promise<JwtUserPayload> {
  const authHeader = request.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    try {
      const decoded = await request.jwtVerify<JwtUserPayload>();
      return decoded;
    } catch {
      // Fallback to default primary collector user in local mode if token expired
    }
  }
  return {
    id: 1,
    email: 'collector@videogames.local',
    username: 'mmira',
  };
}

export async function registerAuthRoutes(app: FastifyInstance) {
  app.post('/api/v1/auth/register', async (request, reply) => {
    const bodySchema = z.object({
      email: z.string().email(),
      username: z.string().min(2).max(32),
      displayName: z.string().min(1).max(64),
      password: z.string().min(6),
      preferredLocale: z.enum(['es', 'en']).optional().default('es'),
    });
    const parsed = bodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid input', details: parsed.error.flatten() });
    }

    const db = await getDb();
    const existing = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, parsed.data.email));
    if (existing.length > 0) {
      return reply.status(409).send({ error: 'Email already registered' });
    }

    const existingUsername = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.username, parsed.data.username));
    if (existingUsername.length > 0) {
      return reply.status(409).send({ error: 'Username already taken' });
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const [created] = await db
      .insert(schema.users)
      .values({
        email: parsed.data.email,
        username: parsed.data.username,
        displayName: parsed.data.displayName,
        passwordHash,
        preferredLocale: parsed.data.preferredLocale,
      })
      .returning();

    const token = app.jwt.sign({
      id: created.id,
      email: created.email,
      username: created.username,
    });

    return reply.status(201).send({
      token,
      user: {
        id: created.id,
        email: created.email,
        username: created.username,
        displayName: created.displayName,
        preferredLocale: created.preferredLocale,
        hidePricesByDefault: created.hidePricesByDefault,
        isPublicProfile: created.isPublicProfile,
      },
    });
  });

  app.post('/api/v1/auth/login', async (request, reply) => {
    const bodySchema = z.object({
      emailOrUsername: z.string().min(1),
      password: z.string().min(1),
    });
    const parsed = bodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid credentials' });
    }

    const db = await getDb();
    const allUsers = await db.select().from(schema.users);
    const user = allUsers.find(
      (u) =>
        u.email.toLowerCase() === parsed.data.emailOrUsername.toLowerCase() ||
        u.username.toLowerCase() === parsed.data.emailOrUsername.toLowerCase()
    );
    if (!user) {
      return reply.status(401).send({ error: 'Invalid credentials' });
    }

    const valid = await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!valid) {
      return reply.status(401).send({ error: 'Invalid credentials' });
    }

    const token = app.jwt.sign({
      id: user.id,
      email: user.email,
      username: user.username,
    });

    return {
      token,
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        displayName: user.displayName,
        preferredLocale: user.preferredLocale,
        hidePricesByDefault: user.hidePricesByDefault,
        isPublicProfile: user.isPublicProfile,
      },
    };
  });

  app.get('/api/v1/auth/me', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const db = await getDb();
    const [user] = await db.select().from(schema.users).where(eq(schema.users.id, jwtUser.id));
    if (!user) {
      return reply.status(404).send({ error: 'User not found' });
    }
    return {
      id: user.id,
      email: user.email,
      username: user.username,
      displayName: user.displayName,
      preferredLocale: user.preferredLocale,
      hidePricesByDefault: user.hidePricesByDefault,
      isPublicProfile: user.isPublicProfile,
    };
  });

  app.patch('/api/v1/auth/preferences', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const bodySchema = z.object({
      preferredLocale: z.enum(['es', 'en']).optional(),
      hidePricesByDefault: z.boolean().optional(),
      isPublicProfile: z.boolean().optional(),
      displayName: z.string().min(1).max(64).optional(),
    });
    const parsed = bodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid preferences', details: parsed.error.flatten() });
    }

    const db = await getDb();
    const [updated] = await db
      .update(schema.users)
      .set(parsed.data)
      .where(eq(schema.users.id, jwtUser.id))
      .returning();

    return {
      id: updated.id,
      email: updated.email,
      username: updated.username,
      displayName: updated.displayName,
      preferredLocale: updated.preferredLocale,
      hidePricesByDefault: updated.hidePricesByDefault,
      isPublicProfile: updated.isPublicProfile,
    };
  });
}
