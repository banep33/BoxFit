import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from './helpers.js';

const validProduct = {
  sku: 'TEST-SKU-1',
  name: 'Test Product',
  category: 'Test',
  lengthCm: 10,
  widthCm: 10,
  heightCm: 10,
  weightKg: 1,
  fragile: false,
  uprightOnly: false,
  color: '#112233'
};

const validBox = {
  code: 'BOX-TEST',
  name: 'Test Box',
  lengthCm: 30,
  widthCm: 20,
  heightCm: 15,
  maxWeightKg: 10,
  boxCostEur: 0.5,
  cardboardWeightKg: 0.2,
  active: true
};

beforeEach(async () => {
  await api.post('/api/demo/reset').expect(200);
});

describe('catalog read', () => {
  it('should_return_seeded_products_boxes_and_carriers_when_catalog_requested', async () => {
    const res = await api.get('/api/catalog').expect(200);
    expect(res.body.products.length).toBeGreaterThanOrEqual(18);
    expect(res.body.boxes.length).toBeGreaterThanOrEqual(6);
    expect(res.body.carriers.length).toBeGreaterThanOrEqual(2);
  });
});

describe('products CRUD', () => {
  it('should_create_update_and_delete_product_when_payload_is_valid', async () => {
    const created = await api.post('/api/catalog/products').send(validProduct).expect(201);
    const id = created.body.id as string;

    const updated = await api
      .put(`/api/catalog/products/${id}`)
      .send({ ...validProduct, name: 'Renamed' })
      .expect(200);
    expect(updated.body.name).toBe('Renamed');

    await api.delete(`/api/catalog/products/${id}`).expect(200);
    const catalog = await api.get('/api/catalog');
    expect(catalog.body.products.find((p: { id: string }) => p.id === id)).toBeUndefined();
  });

  it.each([
    ['zero length', { lengthCm: 0 }],
    ['negative weight', { weightKg: -1 }],
    ['empty sku', { sku: '' }],
    ['bad colour', { color: 'red' }],
    ['string number', { widthCm: '10' }]
  ])('should_reject_product_with_400_when_%s', async (_name, patch) => {
    const res = await api
      .post('/api/catalog/products')
      .send({ ...validProduct, ...patch });
    expect(res.status).toBe(400);
  });

  it('should_store_sql_injection_payload_as_literal_text_when_used_in_sku', async () => {
    const before = (await api.get('/api/catalog')).body.products.length;
    const payload = "x'); DROP TABLE products;--";
    await api.post('/api/catalog/products').send({ ...validProduct, sku: payload }).expect(201);
    const catalog = await api.get('/api/catalog').expect(200);
    expect(catalog.body.products.length).toBe(before + 1);
    expect(catalog.body.products.some((p: { sku: string }) => p.sku === payload)).toBe(true);
  });

  it('should_return_404_when_deleting_unknown_product [BUG-DEL-404]', async () => {
    const res = await api.delete('/api/catalog/products/does-not-exist');
    expect(res.status).toBe(404);
  });

  it('should_create_distinct_products_when_created_in_the_same_millisecond [BUG-ID-COLLISION]', async () => {
    const spy = vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    try {
      const before = (await api.get('/api/catalog')).body.products.length;
      await api.post('/api/catalog/products').send({ ...validProduct, sku: 'SAME-MS-1' }).expect(201);
      await api.post('/api/catalog/products').send({ ...validProduct, sku: 'SAME-MS-2' }).expect(201);
      const after = (await api.get('/api/catalog')).body.products.length;
      expect(after - before).toBe(2);
    } finally {
      spy.mockRestore();
    }
  });

  it('should_return_409_and_keep_original_when_sku_already_exists [BUG-DUP-SKU]', async () => {
    const first = await api.post('/api/catalog/products').send(validProduct).expect(201);
    const dup = await api.post('/api/catalog/products').send({ ...validProduct, name: 'Dup' });
    expect(dup.status).toBe(409);
    const catalog = await api.get('/api/catalog');
    expect(catalog.body.products.some((p: { id: string }) => p.id === first.body.id)).toBe(true);
  });
});

describe('boxes CRUD', () => {
  it('should_create_and_delete_box_when_payload_is_valid', async () => {
    const created = await api.post('/api/catalog/boxes').send(validBox).expect(201);
    await api.delete(`/api/catalog/boxes/${created.body.id}`).expect(200);
  });

  it('should_accept_full_update_when_toggling_active_with_complete_payload', async () => {
    const created = await api.post('/api/catalog/boxes').send(validBox).expect(201);
    const res = await api
      .put(`/api/catalog/boxes/${created.body.id}`)
      .send({ ...validBox, active: false })
      .expect(200);
    expect(res.body.active).toBe(false);
  });

  it('should_accept_partial_update_when_only_active_flag_is_sent [BUG-TOGGLE-ACTIVE]', async () => {
    const created = await api.post('/api/catalog/boxes').send(validBox).expect(201);
    const res = await api.put(`/api/catalog/boxes/${created.body.id}`).send({ active: false });
    expect(res.status).toBe(200);
  });

  it.each([
    ['negative cost', { boxCostEur: -1 }],
    ['zero max weight', { maxWeightKg: 0 }],
    ['missing code', { code: '' }]
  ])('should_reject_box_with_400_when_%s', async (_name, patch) => {
    const res = await api.post('/api/catalog/boxes').send({ ...validBox, ...patch });
    expect(res.status).toBe(400);
  });
});

describe('carriers', () => {
  it('should_update_carrier_when_payload_is_valid', async () => {
    const { body } = await api.get('/api/catalog');
    const carrier = body.carriers[0];
    const res = await api
      .put(`/api/catalog/carriers/${carrier.id}`)
      .send({ ...carrier, overweightPerKgEur: 2.5 })
      .expect(200);
    expect(res.body.overweightPerKgEur).toBe(2.5);
  });

  it('should_reject_carrier_with_400_when_tiers_are_empty', async () => {
    const { body } = await api.get('/api/catalog');
    const carrier = body.carriers[0];
    const res = await api.put(`/api/catalog/carriers/${carrier.id}`).send({ ...carrier, tiers: [] });
    expect(res.status).toBe(400);
  });
});

describe('presets and reset', () => {
  it('should_return_three_presets_when_requested', async () => {
    const res = await api.get('/api/demo/presets').expect(200);
    expect(res.body.length).toBeGreaterThanOrEqual(3);
  });

  it('should_restore_seed_data_when_reset_is_called', async () => {
    const seeded = (await api.get('/api/catalog')).body.products.length;
    await api.post('/api/catalog/products').send(validProduct).expect(201);
    await api.post('/api/demo/reset').expect(200);
    const catalog = await api.get('/api/catalog');
    expect(catalog.body.products).toHaveLength(seeded);
  });
});

describe('POST /api/pack', () => {
  async function firstIds() {
    const { body } = await api.get('/api/catalog');
    return { product: body.products[0].id as string, carrier: body.carriers[0].id as string, body };
  }

  it('should_return_single_box_solution_when_order_is_valid', async () => {
    const { product, carrier } = await firstIds();
    const res = await api
      .post('/api/pack')
      .send({ items: [{ productId: product, quantity: 1 }], carrierId: carrier })
      .expect(200);
    expect(res.body.optimized.boxes).toHaveLength(1);
    expect(res.body.unpackedProductIds).toHaveLength(0);
  });

  it.each([
    ['empty items', { items: [] }],
    ['zero quantity', { items: [{ productId: 'x', quantity: 0 }] }],
    ['fractional quantity', { items: [{ productId: 'x', quantity: 1.5 }] }],
    ['negative quantity', { items: [{ productId: 'x', quantity: -3 }] }],
    ['missing carrier', { items: [{ productId: 'x', quantity: 1 }], carrierId: '' }]
  ])('should_return_400_when_%s', async (_name, patch) => {
    const res = await api
      .post('/api/pack')
      .send({ carrierId: 'c', ...patch });
    expect(res.status).toBe(400);
  });

  it('should_report_unpacked_ids_when_every_box_is_inactive', async () => {
    const { product, carrier, body } = await firstIds();
    for (const b of body.boxes) {
      await api.put(`/api/catalog/boxes/${b.id}`).send({ ...b, active: false }).expect(200);
    }
    const res = await api
      .post('/api/pack')
      .send({ items: [{ productId: product, quantity: 1 }], carrierId: carrier })
      .expect(200);
    expect(res.body.unpackedProductIds.length).toBeGreaterThan(0);
  });

  it('should_limit_solution_to_allowed_boxes_when_allowedBoxIds_given', async () => {
    const { product, carrier, body } = await firstIds();
    const largest = body.boxes[body.boxes.length - 1];
    const res = await api
      .post('/api/pack')
      .send({ items: [{ productId: product, quantity: 1 }], carrierId: carrier, allowedBoxIds: [largest.id] })
      .expect(200);
    expect(res.body.optimized.boxes[0].box.id).toBe(largest.id);
  });

  it('should_reject_order_when_productId_does_not_exist [BUG-UNKNOWN-PRODUCT]', async () => {
    const { carrier } = await firstIds();
    const res = await api
      .post('/api/pack')
      .send({ items: [{ productId: 'ghost', quantity: 1 }], carrierId: carrier });
    expect([400, 404, 422]).toContain(res.status);
  });

  it('should_reject_order_when_carrierId_does_not_exist [BUG-UNKNOWN-CARRIER]', async () => {
    const { product } = await firstIds();
    const res = await api
      .post('/api/pack')
      .send({ items: [{ productId: product, quantity: 1 }], carrierId: 'ghost-carrier' });
    expect([400, 404, 422]).toContain(res.status);
  });
});

describe('POST /api/audit/batch', () => {
  it('should_audit_demo_dataset_when_no_file_uploaded', async () => {
    const res = await api.post('/api/audit/batch').send({ carrierId: 'eu-express' });
    expect(res.status).toBe(200);
  });

  it('should_audit_uploaded_csv_when_rows_match_known_skus', async () => {
    const csv = 'order_id,sku,quantity\nA1,WHEY-2KG,1\nA1,SHAMP-1L,2\nA2,HUB-USBC-8IN1,1\n';
    const res = await api
      .post('/api/audit/batch')
      .attach('csvFile', Buffer.from(csv), 'orders.csv')
      .field('carrierId', 'eu-express');
    expect(res.status).toBe(200);
  });

  it('should_return_400_when_csv_has_no_known_skus', async () => {
    const csv = 'order_id,sku,quantity\nA1,NOPE,1\n';
    const res = await api
      .post('/api/audit/batch')
      .attach('csvFile', Buffer.from(csv), 'orders.csv');
    expect(res.status).toBe(400);
  });

  it('should_return_400_when_upload_is_binary_garbage', async () => {
    const res = await api
      .post('/api/audit/batch')
      .attach('csvFile', Buffer.from([0, 1, 2, 3, 255, 254, 253]), 'x.csv');
    expect(res.status).toBe(400);
  });

  it('should_not_crash_when_csv_contains_formula_injection_in_order_id', async () => {
    const csv = 'order_id,sku,quantity\n=CMD|calc!A1,WHEY-2KG,1\n';
    const res = await api
      .post('/api/audit/batch')
      .attach('csvFile', Buffer.from(csv), 'orders.csv');
    expect(res.status).toBe(200);
  });

  it('should_serve_sample_csv_when_requested', async () => {
    const res = await api.get('/api/audit/sample-csv').expect(200);
    expect(res.text).toContain('order_id');
  });
});

describe('partial updates keep untouched fields', () => {
  it('should_not_reset_fragile_flag_or_colour_when_only_name_changes', async () => {
    const created = await api
      .post('/api/catalog/products')
      .send({ ...validProduct, fragile: true, uprightOnly: true, color: '#abcdef', category: 'Glass' })
      .expect(201);
    const res = await api.put(`/api/catalog/products/${created.body.id}`).send({ name: 'Renamed' }).expect(200);
    expect(res.body).toMatchObject({ name: 'Renamed', fragile: true, uprightOnly: true, color: '#abcdef', category: 'Glass' });
  });

  it('should_keep_box_dimensions_when_only_active_flag_changes', async () => {
    const created = await api.post('/api/catalog/boxes').send(validBox).expect(201);
    const res = await api.put(`/api/catalog/boxes/${created.body.id}`).send({ active: false }).expect(200);
    expect(res.body).toMatchObject({ active: false, lengthCm: 30, code: 'BOX-TEST' });
  });

  it('should_return_404_when_updating_unknown_product', async () => {
    const res = await api.put('/api/catalog/products/ghost').send({ name: 'x' });
    expect(res.status).toBe(404);
  });

  it('should_return_409_when_update_would_duplicate_another_sku', async () => {
    const a = await api.post('/api/catalog/products').send(validProduct).expect(201);
    const b = await api.post('/api/catalog/products').send({ ...validProduct, sku: 'OTHER-SKU' }).expect(201);
    const res = await api.put(`/api/catalog/products/${b.body.id}`).send({ sku: a.body.sku });
    expect(res.status).toBe(409);
  });
});

describe('csv quantity validation', () => {
  it.each([['0'], ['-3'], ['abc'], ['1.5']])('should_return_400_when_quantity_is_%s', async quantity => {
    const csv = `order_id,sku,quantity
A1,WHEY-2KG,${quantity}
`;
    const res = await api.post('/api/audit/batch').attach('csvFile', Buffer.from(csv), 'orders.csv');
    expect(res.status).toBe(400);
  });
});

describe('partial updates keep untouched fields', () => {
  it('should_not_reset_fragile_flag_or_colour_when_only_name_changes', async () => {
    const created = await api
      .post('/api/catalog/products')
      .send({ ...validProduct, fragile: true, uprightOnly: true, color: '#abcdef', category: 'Glass' })
      .expect(201);
    const res = await api.put(`/api/catalog/products/${created.body.id}`).send({ name: 'Renamed' }).expect(200);
    expect(res.body).toMatchObject({ name: 'Renamed', fragile: true, uprightOnly: true, color: '#abcdef', category: 'Glass' });
  });

  it('should_keep_box_dimensions_when_only_active_flag_changes', async () => {
    const created = await api.post('/api/catalog/boxes').send(validBox).expect(201);
    const res = await api.put(`/api/catalog/boxes/${created.body.id}`).send({ active: false }).expect(200);
    expect(res.body).toMatchObject({ active: false, lengthCm: 30, code: 'BOX-TEST' });
  });

  it('should_return_404_when_updating_unknown_product', async () => {
    const res = await api.put('/api/catalog/products/ghost').send({ name: 'x' });
    expect(res.status).toBe(404);
  });

  it('should_return_409_when_update_would_duplicate_another_sku', async () => {
    const a = await api.post('/api/catalog/products').send(validProduct).expect(201);
    const b = await api.post('/api/catalog/products').send({ ...validProduct, sku: 'OTHER-SKU' }).expect(201);
    const res = await api.put(`/api/catalog/products/${b.body.id}`).send({ sku: a.body.sku });
    expect(res.status).toBe(409);
  });
});

describe('csv quantity validation', () => {
  it.each([['0'], ['-3'], ['abc'], ['1.5']])('should_return_400_when_quantity_is_%s', async quantity => {
    const csv = `order_id,sku,quantity
A1,WHEY-2KG,${quantity}
`;
    const res = await api.post('/api/audit/batch').attach('csvFile', Buffer.from(csv), 'orders.csv');
    expect(res.status).toBe(400);
  });
});
