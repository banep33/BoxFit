import { app } from './app.js';
import { assertAuthConfig, seedAccounts } from './auth.js';
import { regenerateSampleCsv } from './sampleCsv.js';
import { getRepository } from './storage/repository.js';

const PORT = process.env.PORT || 3001;

async function main(): Promise<void> {
  assertAuthConfig();
  await getRepository();
  await seedAccounts();
  regenerateSampleCsv();
  const server = app.listen(Number(PORT), '0.0.0.0', () => {
    console.log(`[BoxFit 3D Server] Running on http://0.0.0.0:${PORT}`);
  });

  // Close the embedded database cleanly so the next start never finds a half-written data directory.
  const shutdown = (): void => {
    server.close();
    getRepository()
      .then(repo => repo.close())
      .finally(() => process.exit(0));
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

main().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
