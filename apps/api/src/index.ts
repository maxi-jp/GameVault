import { buildServer } from './server.js';
import { getDb, closeDb } from './db/client.js';

const PORT = Number(process.env.PORT ?? 3001);

async function start() {
  await getDb();
  const app = await buildServer();

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`\nReceived ${signal}, shutting down cleanly...`);
    try {
      await app.close();
      await closeDb();
    } finally {
      process.exit(0);
    }
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({ port: PORT, host: '0.0.0.0' });
  console.log(`GameVault API listening on http://localhost:${PORT}`);
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
