import { app } from './app.js';
import { getDb } from './db.js';

const PORT = process.env.PORT || 3001;

// Ensure DB is initialized before listening
getDb()
  .then(() => {
    app.listen(Number(PORT), '0.0.0.0', () => {
      console.log(`[BoxFit 3D Server] Running on http://0.0.0.0:${PORT}`);
    });
  })
  .catch(err => {
    console.error('Failed to initialize database:', err);
    process.exit(1);
  });
