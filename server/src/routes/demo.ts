import { Router } from 'express';
import { tenantOf } from '../auth.js';
import { regenerateSampleCsv } from '../sampleCsv.js';
import { getRepository } from '../storage/repository.js';
import { HttpError } from '../errors.js';
import { isProduction } from '../security.js';

const router = Router();

// GET /api/demo/presets
router.get('/presets', async (req, res, next) => {
  try {
    const presets = await (await getRepository()).getAllPresets();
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
    await (await getRepository()).resetTenant(tenantOf(req));
    regenerateSampleCsv();
    res.json({ success: true, message: 'Database reset to default seed data.' });
  } catch (err) {
    next(err);
  }
});

export default router;
