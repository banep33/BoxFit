import { Router } from 'express';
import { z } from 'zod';
import { packOrder } from '@boxfit/engine';
import { getAllBoxes, getAllCarriers, getAllProducts } from '../db.js';

const router = Router();

const packRequestSchema = z.object({
  items: z.array(
    z.object({
      productId: z.string().min(1),
      quantity: z.number().int().positive()
    })
  ).min(1),
  carrierId: z.string().min(1),
  allowedBoxIds: z.array(z.string()).optional()
});

// POST /api/pack
router.post('/', async (req, res, next) => {
  try {
    const validated = packRequestSchema.parse(req.body);
    const [products, boxes, carriers] = await Promise.all([
      getAllProducts(),
      getAllBoxes(),
      getAllCarriers()
    ]);

    const result = packOrder(validated, products, boxes, carriers);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
