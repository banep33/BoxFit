import { Router } from 'express';
import { z } from 'zod';
import { packOrder } from '@boxfit/engine';
import { unprocessable } from '../errors.js';
import { tenantOf } from '../auth.js';
import { getRepository } from '../storage/repository.js';

const router = Router();

const MAX_ORDER_LINES = 100;
const MAX_QUANTITY_PER_LINE = 500;
const MAX_UNITS_PER_ORDER = 1000;

const packRequestSchema = z
  .object({
    items: z
      .array(
        z.object({
          productId: z.string().min(1),
          quantity: z.number().int().positive().max(MAX_QUANTITY_PER_LINE)
        })
      )
      .min(1)
      .max(MAX_ORDER_LINES),
    carrierId: z.string().min(1),
    allowedBoxIds: z.array(z.string()).max(100).optional()
  })
  .refine(order => order.items.reduce((sum, line) => sum + line.quantity, 0) <= MAX_UNITS_PER_ORDER, {
    message: `Order may contain at most ${MAX_UNITS_PER_ORDER} units`
  });

// POST /api/pack
router.post('/', async (req, res, next) => {
  try {
    const validated = packRequestSchema.parse(req.body);
    const tenantId = tenantOf(req);
    const repo = await getRepository();
    const [products, boxes, carriers] = await Promise.all([
      repo.getAllProducts(tenantId),
      repo.getAllBoxes(tenantId),
      repo.getAllCarriers(tenantId)
    ]);

    if (!carriers.some(carrier => carrier.id === validated.carrierId)) {
      throw unprocessable(`Unknown carrierId "${validated.carrierId}"`);
    }
    const knownProductIds = new Set(products.map(product => product.id));
    const unknownProductIds = validated.items
      .map(line => line.productId)
      .filter(id => !knownProductIds.has(id));
    if (unknownProductIds.length > 0) {
      throw unprocessable('Order contains unknown products', { unknownProductIds });
    }

    res.json(packOrder(validated, products, boxes, carriers));
  } catch (err) {
    next(err);
  }
});

export default router;
