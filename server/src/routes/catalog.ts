import { Router } from 'express';
import { z } from 'zod';
import {
  deleteBox,
  deleteProduct,
  getAllBoxes,
  getAllCarriers,
  getAllProducts,
  getCarrierById,
  upsertBox,
  upsertCarrier,
  upsertProduct
} from '../db.js';

const router = Router();

// Validation schemas
const productSchema = z.object({
  id: z.string().optional(),
  sku: z.string().min(1),
  name: z.string().min(1),
  category: z.string().default('General'),
  lengthCm: z.number().positive(),
  widthCm: z.number().positive(),
  heightCm: z.number().positive(),
  weightKg: z.number().positive(),
  fragile: z.boolean().default(false),
  uprightOnly: z.boolean().default(false),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#3B82F6')
});

const boxSchema = z.object({
  id: z.string().optional(),
  code: z.string().min(1),
  name: z.string().min(1),
  lengthCm: z.number().positive(),
  widthCm: z.number().positive(),
  heightCm: z.number().positive(),
  maxWeightKg: z.number().positive(),
  boxCostEur: z.number().nonnegative(),
  cardboardWeightKg: z.number().nonnegative(),
  active: z.boolean().default(true)
});

const carrierTierSchema = z.object({
  maxBillableKg: z.number().positive(),
  priceEur: z.number().nonnegative()
});

const carrierSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  dimDivisor: z.number().positive(),
  overweightPerKgEur: z.number().nonnegative(),
  tiers: z.array(carrierTierSchema).min(1)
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
router.post('/products', async (req, res, next) => {
  try {
    const validated = productSchema.parse(req.body);
    const id = validated.id || `prod-${Date.now()}`;
    const product = { ...validated, id };
    await upsertProduct(product);
    res.status(201).json(product);
  } catch (err) {
    next(err);
  }
});

router.put('/products/:id', async (req, res, next) => {
  try {
    const validated = productSchema.parse(req.body);
    const product = { ...validated, id: req.params.id };
    await upsertProduct(product);
    res.json(product);
  } catch (err) {
    next(err);
  }
});

router.delete('/products/:id', async (req, res, next) => {
  try {
    await deleteProduct(req.params.id);
    res.json({ success: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});

// Boxes CRUD
router.post('/boxes', async (req, res, next) => {
  try {
    const validated = boxSchema.parse(req.body);
    const id = validated.id || `box-${Date.now()}`;
    const box = { ...validated, id };
    await upsertBox(box);
    res.status(201).json(box);
  } catch (err) {
    next(err);
  }
});

router.put('/boxes/:id', async (req, res, next) => {
  try {
    const validated = boxSchema.parse(req.body);
    const box = { ...validated, id: req.params.id };
    await upsertBox(box);
    res.json(box);
  } catch (err) {
    next(err);
  }
});

router.delete('/boxes/:id', async (req, res, next) => {
  try {
    await deleteBox(req.params.id);
    res.json({ success: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});

// Carriers
router.put('/carriers/:id', async (req, res, next) => {
  try {
    const validated = carrierSchema.parse(req.body);
    const carrier = { ...validated, id: req.params.id };
    await upsertCarrier(carrier);
    res.json(carrier);
  } catch (err) {
    next(err);
  }
});

export default router;
