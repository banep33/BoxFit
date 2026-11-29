import { app } from './app.js';
import { assertAuthConfig, seedAccounts } from './auth.js';
import { getRepository } from './storage/repository.js';

const PORT = process.env.PORT || 3001;

async function main(): Promise<void> {
  assertAuthConfig();
  await getRepository();
  await seedAccounts();
  app.listen(Number(PORT), '0.0.0.0', () => {
    console.log(`[BoxFit 3D Server] Running on http://0.0.0.0:${PORT}`);
  });
}

main().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
