import { Router } from 'express';
import { getAllPresets, resetDatabase } from '../db.js';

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
    await resetDatabase();
    res.json({ success: true, message: 'Database reset to default seed data.' });
  } catch (err) {
    next(err);
  }
});

export default router;
