import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import compress from '@fastify/compress';
import { bumpDataVersion } from './db/client.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerCatalogRoutes } from './routes/catalog.js';
import { registerCollectionRoutes } from './routes/collection.js';
import { registerAnalyticsRoutes } from './routes/analytics.js';
import { registerSyncRoutes } from './routes/sync.js';
import { registerMetadataRoutes } from './routes/metadata.js';
import { registerPublicRoutes } from './routes/public.js';

export async function buildServer(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: false,
  });

  await app.register(cors, {
    origin: true,
    credentials: true,
  });

  await app.register(jwt, {
    secret: process.env.JWT_SECRET ?? 'gamevault-local-dev-secret-key-2026',
  });

  await app.register(compress, {
    global: true,
    threshold: 1024,
  });

  // Increment snapshot version after any successful write mutation so ETag/304 stays fresh
  app.addHook('onResponse', async (request, reply) => {
    if (
      request.method !== 'GET' &&
      request.method !== 'HEAD' &&
      request.method !== 'OPTIONS' &&
      reply.statusCode < 400
    ) {
      bumpDataVersion();
    }
  });

  app.get('/api/v1/health', async () => ({
    status: 'ok',
    timestamp: new Date().toISOString(),
  }));

  await registerAuthRoutes(app);
  await registerCatalogRoutes(app);
  await registerCollectionRoutes(app);
  await registerAnalyticsRoutes(app);
  await registerSyncRoutes(app);
  await registerMetadataRoutes(app);
  await registerPublicRoutes(app);

  return app;
}
