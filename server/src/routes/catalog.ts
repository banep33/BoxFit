import { randomUUID } from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { idempotency } from '../security.js';
import { notFound } from '../errors.js';
import {
  deleteBox,
  deleteProduct,
  getAllBoxes,
  getAllCarriers,
  getAllProducts,
  getBoxById,
  getProductById,
  upsertBox,
  upsertCarrier,
  upsertProduct
} from '../db.js';

const router = Router();

// Validation schemas
const productFields = z.object({
  id: z.string().optional(),
  sku: z.string().min(1),
  name: z.string().min(1),
  category: z.string(),
  lengthCm: z.number().positive(),
  widthCm: z.number().positive(),
  heightCm: z.number().positive(),
  weightKg: z.number().positive(),
  fragile: z.boolean(),
  uprightOnly: z.boolean(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/)
});

// Defaults apply on create only. Update schemas must not inject defaults into untouched fields.
const productSchema = productFields.extend({
  category: productFields.shape.category.default('General'),
  fragile: productFields.shape.fragile.default(false),
  uprightOnly: productFields.shape.uprightOnly.default(false),
  color: productFields.shape.color.default('#3B82F6')
});
const productUpdateSchema = productFields.partial();

const boxFields = z.object({
  id: z.string().optional(),
  code: z.string().min(1),
  name: z.string().min(1),
  lengthCm: z.number().positive(),
  widthCm: z.number().positive(),
  heightCm: z.number().positive(),
  maxWeightKg: z.number().positive(),
  boxCostEur: z.number().nonnegative(),
  cardboardWeightKg: z.number().nonnegative(),
  active: z.boolean()
});

const boxSchema = boxFields.extend({ active: boxFields.shape.active.default(true) });
const boxUpdateSchema = boxFields.partial();

const carrierTierSchema = z.object({
  maxBillableKg: z.number().positive(),
  priceEur: z.number().nonnegative()
});

const carrierSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1),
  dimDivisor: z.number().positive(),
  overweightPerKgEur: z.number().nonnegative(),
  tiers: z.array(carrierTierSchema).min(1),
  fuelSurchargePct: z.number().nonnegative().optional(),
  oversizeLengthCm: z.number().positive().optional(),
  oversizeFeeEur: z.number().nonnegative().optional(),
  maxLengthPlusGirthCm: z.number().positive().optional(),
  girthFeeEur: z.number().nonnegative().optional()
});

// GET /api/catalog
router.get('/', async (req, res, next) => {
  try {
    const [products, boxes, carriers] = await Promise.all([
      getAllProducts(),
      getAllBoxes(),
      getAllCarriers()
    ]);
    res.json({ products, boxes, carriers });
  } catch (err) {
    next(err);
  }
});

// Products CRUD
router.post('/products', idempotency, async (req, res, next) => {
  try {
    const validated = productSchema.parse(req.body);
    const product = { ...validated, id: validated.id || `prod-${randomUUID()}` };
    await upsertProduct(product);
    res.status(201).json(product);
  } catch (err) {
    next(err);
  }
});

router.put('/products/:id', async (req, res, next) => {
  try {
    const existing = await getProductById(req.params.id);
    if (!existing) throw notFound('Product');
    const changes = productUpdateSchema.parse(req.body);
    const product = { ...existing, ...changes, id: existing.id };
    await upsertProduct(product);
    res.json(product);
  } catch (err) {
    next(err);
  }
});

router.delete('/products/:id', async (req, res, next) => {
  try {
    if (!(await deleteProduct(req.params.id))) throw notFound('Product');
    res.json({ success: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});

// Boxes CRUD
router.post('/boxes', idempotency, async (req, res, next) => {
  try {
    const validated = boxSchema.parse(req.body);
    const box = { ...validated, id: validated.id || `box-${randomUUID()}` };
    await upsertBox(box);
    res.status(201).json(box);
  } catch (err) {
    next(err);
  }
});

router.put('/boxes/:id', async (req, res, next) => {
  try {
    const existing = await getBoxById(req.params.id);
    if (!existing) throw notFound('Box');
    const changes = boxUpdateSchema.parse(req.body);
    const box = { ...existing, ...changes, id: existing.id };
    await upsertBox(box);
    res.json(box);
  } catch (err) {
    next(err);
  }
});

router.delete('/boxes/:id', async (req, res, next) => {
  try {
    if (!(await deleteBox(req.params.id))) throw notFound('Box');
    res.json({ success: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});

// Carriers
router.put('/carriers/:id', async (req, res, next) => {
  try {
    if (!(await getAllCarriers()).some(c => c.id === req.params.id)) throw notFound('Carrier');
    const validated = carrierSchema.parse(req.body);
    const carrier = { ...validated, id: req.params.id };
    await upsertCarrier(carrier);
    res.json(carrier);
  } catch (err) {
    next(err);
  }
});

export default router;
