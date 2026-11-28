import { Router } from 'express';
import { getAllPresets, resetDatabase } from '../db.js';
import { HttpError } from '../errors.js';
import { isProduction } from '../security.js';

const router = Router();

// GET /api/demo/presets
router.get('/presets', async (req, res, next) => {
  try {
    const presets = await getAllPresets();
    res.json(presets);
  } catch (err) {
    next(err);
  }
});

// POST /api/demo/reset
router.post('/reset', async (req, res, next) => {
  try {
    if (isProduction() && process.env.BOXFIT_ALLOW_DEMO_RESET !== '1') {
      throw new HttpError(403, 'Demo reset is disabled in production');
    }
    await resetDatabase();
    res.json({ success: true, message: 'Database reset to default seed data.' });
  } catch (err) {
    next(err);
  }
});

export default router;
