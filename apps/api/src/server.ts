import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import compress from '@fastify/compress';
import fastifyStatic from '@fastify/static';
import { bumpDataVersion } from './db/client.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerCatalogRoutes } from './routes/catalog.js';
import { registerCollectionRoutes } from './routes/collection.js';
import { registerAnalyticsRoutes } from './routes/analytics.js';
import { registerSyncRoutes } from './routes/sync.js';
import { registerMetadataRoutes } from './routes/metadata.js';
import { registerPublicRoutes } from './routes/public.js';
import { registerWantedRoutes } from './routes/wanted.js';
import { registerStashRoutes } from './routes/stash.js';
import { registerPlaylogRoutes } from './routes/playlogs.js';
import { registerHallOfFameRoutes } from './routes/hallOfFame.js';

export async function buildServer(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: false,
  });

  await app.register(cors, {
    origin: true,
    credentials: true,
    exposedHeaders: ['ETag'],
  });

  await app.register(jwt, {
    secret: process.env.JWT_SECRET ?? 'gamevault-local-dev-secret-key-2026',
  });

  await app.register(compress, {
    global: true,
    threshold: 1024,
  });

  // Increment snapshot version after any successful snapshot-affecting write so ETag/304 stays fresh
  const NON_SNAPSHOT_WRITE_PREFIXES = [
    '/api/v1/covers/upload',
    '/api/v1/metadata/covers/refresh-disk-cache',
    '/api/v1/metadata/covers/clean-orphans',
    '/api/v1/metadata/covers/resolve-batch',
    '/api/v1/metadata/steam/',
    '/api/v1/sync/push',
    '/api/v1/auth/',
  ];
  app.addHook('onResponse', async (request, reply) => {
    if (
      request.method !== 'GET' &&
      request.method !== 'HEAD' &&
      request.method !== 'OPTIONS' &&
      reply.statusCode < 400
    ) {
      const urlPath = request.url.split('?')[0] ?? '';
      if (!NON_SNAPSHOT_WRITE_PREFIXES.some((prefix) => urlPath.startsWith(prefix))) {
        bumpDataVersion();
      }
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
  await registerWantedRoutes(app);
  await registerStashRoutes(app);
  await registerPlaylogRoutes(app);
  await registerHallOfFameRoutes(app);

  // Serve built PWA static assets (apps/web/dist) when available for single-port hosting (e.g. Tailscale Serve)
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const webDistDir = path.resolve(__dirname, '../../web/dist');
  if (fs.existsSync(webDistDir)) {
    await app.register(fastifyStatic, {
      root: webDistDir,
      prefix: '/',
    });
    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith('/api/')) {
        return reply.status(404).send({ error: 'Not found' });
      }
      return reply.sendFile('index.html');
    });
  }

  return app;
}
