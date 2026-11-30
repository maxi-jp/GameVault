import { buildServer } from './server.js';
import { getDb } from './db/client.js';

const PORT = Number(process.env.PORT ?? 3001);

async function start() {
  await getDb();
  const app = await buildServer();
  await app.listen({ port: PORT, host: '0.0.0.0' });
  console.log(`GameVault API listening on http://localhost:${PORT}`);
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
