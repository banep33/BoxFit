import request from 'supertest';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { hashPassword, seedAccounts } from '../src/auth.js';
import { getRepository } from '../src/storage/repository.js';
import { api, anonymous } from './helpers.js';

const PASSWORD = 'boxfit-demo';

async function cookieFor(email: string, password = PASSWORD): Promise<string> {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  return (res.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
}

const as = (cookie: string) => ({
  get: (url: string) => request(app).get(url).set('Cookie', cookie),
  post: (url: string) => request(app).post(url).set('Cookie', cookie),
  put: (url: string) => request(app).put(url).set('Cookie', cookie),
  delete: (url: string) => request(app).delete(url).set('Cookie', cookie)
});

const shipment = {
  orderId: 'ORD-T-1',
  boxCodes: ['BOX-M'],
  totalCostEur: 6.5,
  voidSpacePct: 32.5,
  ppwrStatus: 'PASS',
  carrierId: 'eu-express',
  source: 'mobile',
  cardboardSavedKg: 0.3
};

beforeAll(async () => {
  await seedAccounts();
});

beforeEach(async () => {
  await api.post('/api/demo/reset');
});

describe('authentication', () => {
  it('should_set_an_httponly_session_cookie_on_login', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'packer@boxfit.local', password: PASSWORD });
    expect(res.status).toBe(200);
    expect(String(res.headers['set-cookie'])).toMatch(/HttpOnly/);
    expect(String(res.headers['set-cookie'])).toMatch(/SameSite=Lax/);
  });

  it('should_reject_a_wrong_password_with_401', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'packer@boxfit.local', password: 'nope' });
    expect(res.status).toBe(401);
  });

  it('should_reject_an_unknown_email_with_the_same_message', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'ghost@boxfit.local', password: 'nope' });
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Invalid email or password');
  });

  it('should_reject_a_tampered_token_with_401', async () => {
    const res = await request(app).get('/api/auth/me').set('Authorization', 'Bearer aaa.bbb.ccc');
    expect(res.status).toBe(401);
  });

  it('should_accept_a_bearer_token_from_login', async () => {
    const login = await request(app).post('/api/auth/login').send({ email: 'manager@boxfit.local', password: PASSWORD });
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${login.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body.user.role).toBe('manager');
  });
});

describe('role based access', () => {
  it('should_forbid_a_packer_from_deleting_boxes', async () => {
    const packer = as(await cookieFor('packer@boxfit.local'));
    expect((await packer.delete('/api/catalog/boxes/box-xs')).status).toBe(403);
  });

  it('should_forbid_a_packer_from_resetting_demo_data', async () => {
    const packer = as(await cookieFor('packer@boxfit.local'));
    expect((await packer.post('/api/demo/reset')).status).toBe(403);
  });

  it('should_forbid_a_packer_from_running_batch_audits', async () => {
    const packer = as(await cookieFor('packer@boxfit.local'));
    expect((await packer.post('/api/audit/batch')).status).toBe(403);
  });

  it('should_let_a_packer_read_the_catalog_and_register_shipments', async () => {
    const packer = as(await cookieFor('packer@boxfit.local'));
    expect((await packer.get('/api/catalog')).status).toBe(200);
    expect((await packer.post('/api/audit/shipments').send(shipment)).status).toBe(201);
  });

  it('should_forbid_a_manager_from_managing_users_and_api_keys', async () => {
    const manager = as(await cookieFor('manager@boxfit.local'));
    expect((await manager.get('/api/users')).status).toBe(403);
    expect((await manager.post('/api/api-keys').send({ name: 'x' })).status).toBe(403);
  });

  it('should_let_a_manager_edit_the_catalog', async () => {
    const manager = as(await cookieFor('manager@boxfit.local'));
    const res = await manager.post('/api/catalog/boxes').send({
      code: 'BOX-RBAC', name: 'RBAC', lengthCm: 10, widthCm: 10, heightCm: 10, maxWeightKg: 5, boxCostEur: 0.4, cardboardWeightKg: 0.1
    });
    expect(res.status).toBe(201);
  });

  it('should_let_an_admin_create_an_api_key_that_works_as_a_credential', async () => {
    const admin = as(await cookieFor('admin@boxfit.local'));
    const created = await admin.post('/api/api-keys').send({ name: 'wms', role: 'manager' });
    expect(created.status).toBe(201);
    const res = await request(app).get('/api/catalog').set('X-API-Key', created.body.key);
    expect(res.status).toBe(200);
  });

  it('should_never_return_password_hashes_from_the_user_list', async () => {
    const admin = as(await cookieFor('admin@boxfit.local'));
    const res = await admin.get('/api/users');
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|scrypt\$/);
  });
});

describe('tenant isolation', () => {
  it('should_not_leak_catalog_or_shipments_across_tenants', async () => {
    const repo = await getRepository();
    await repo.ensureTenant('tenant-b', 'Warehouse B');
    await repo.createUser({
      id: 'user-b-admin',
      tenantId: 'tenant-b',
      email: 'admin@tenant-b.test',
      passwordHash: hashPassword(PASSWORD),
      role: 'admin'
    });
    await api.post('/api/audit/shipments').send(shipment).expect(201);

    const tenantB = as(await cookieFor('admin@tenant-b.test'));
    const shipments = await tenantB.get('/api/audit/shipments');
    expect(shipments.body).toEqual([]);

    await tenantB.delete('/api/catalog/products/prod-whey-protein').expect(200);
    const defaultCatalog = await api.get('/api/catalog');
    expect(defaultCatalog.body.products.some((p: { id: string }) => p.id === 'prod-whey-protein')).toBe(true);
  });
});

describe('packed shipment register', () => {
  it('should_store_and_filter_shipments_by_status', async () => {
    await api.post('/api/audit/shipments').send(shipment).expect(201);
    await api.post('/api/audit/shipments').send({ ...shipment, orderId: 'ORD-T-2', ppwrStatus: 'VIOLATION', voidSpacePct: 80 }).expect(201);
    const violations = await api.get('/api/audit/shipments?status=VIOLATION');
    expect(violations.body).toHaveLength(1);
    expect(violations.body[0].orderId).toBe('ORD-T-2');
  });

  it('should_reject_an_invalid_shipment_with_400', async () => {
    const res = await api.post('/api/audit/shipments').send({ ...shipment, voidSpacePct: 140 });
    expect(res.status).toBe(400);
  });

  it('should_reject_an_invalid_status_filter_with_400', async () => {
    expect((await api.get('/api/audit/shipments?status=MAYBE')).status).toBe(400);
  });
});

describe('audit route validation', () => {
  it('should_reject_an_incomplete_exception_with_400', async () => {
    expect((await api.post('/api/audit/exceptions').send({ orderId: 'x' })).status).toBe(400);
  });

  it('should_reject_an_oversized_exception_reason_with_400', async () => {
    const res = await api.post('/api/audit/exceptions').send({
      orderId: 'x', boxCode: 'B', voidSpacePct: 60, reason: 'r'.repeat(501), carrierId: 'eu-express'
    });
    expect(res.status).toBe(400);
  });

  it('should_reject_an_invalid_ideal_box_request_with_400', async () => {
    const res = await api.post('/api/audit/log-ideal-box').send({
      orderId: 'x', usedBoxCode: 'B', voidSpacePct: 60, idealLengthCm: -5, idealWidthCm: 5, idealHeightCm: 5, potentialSavingsEur: 1
    });
    expect(res.status).toBe(400);
  });

  it('should_reject_invalid_resolve_dimensions_with_400', async () => {
    expect((await api.post('/api/audit/procurement-logs/resolve').send({ idealLengthCm: 'a' })).status).toBe(400);
  });

  it('should_store_a_valid_exception_and_list_it', async () => {
    await api.post('/api/audit/exceptions').send({
      orderId: 'ORD-X', boxCode: 'BOX-L', voidSpacePct: 61, reason: 'Fragile', carrierId: 'eu-express'
    }).expect(201);
    const list = await api.get('/api/audit/exceptions');
    expect(list.body.some((e: { orderId: string }) => e.orderId === 'ORD-X')).toBe(true);
  });
});

describe('compliance exports', () => {
  it('should_neutralise_spreadsheet_formulas_in_the_csv_export', async () => {
    await api.post('/api/audit/exceptions').send({
      orderId: '=CMD|calc', boxCode: 'BOX-L', voidSpacePct: 61, reason: '@SUM(1)', carrierId: 'eu-express'
    }).expect(201);
    const res = await api.get('/api/audit/export-compliance-csv');
    expect(res.text).toContain('"\'=CMD|calc"');
    expect(res.text).toContain('"\'@SUM(1)"');
    expect(res.text).not.toMatch(/,"=CMD/);
  });

  it('should_include_all_three_record_types_in_the_csv', async () => {
    await api.post('/api/audit/shipments').send(shipment).expect(201);
    await api.post('/api/audit/exceptions').send({ orderId: 'O', boxCode: 'B', voidSpacePct: 61, reason: 'r', carrierId: 'eu-express' }).expect(201);
    await api.post('/api/audit/log-ideal-box').send({
      orderId: 'O', usedBoxCode: 'B', voidSpacePct: 61, idealLengthCm: 20, idealWidthCm: 20, idealHeightCm: 20, potentialSavingsEur: 2
    }).expect(200);
    const csv = (await api.get('/api/audit/export-compliance-csv')).text;
    expect(csv).toContain('PACKED_SHIPMENT');
    expect(csv).toContain('ARTICLE_24_EXCEPTION');
    expect(csv).toContain('PROCUREMENT_GAP');
  });

  it('should_render_a_print_ready_html_report_that_escapes_user_text', async () => {
    await api.post('/api/audit/exceptions').send({
      orderId: '<script>alert(1)</script>', boxCode: 'B', voidSpacePct: 61, reason: 'r', carrierId: 'eu-express'
    }).expect(201);
    const res = await api.get('/api/audit/compliance-report');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).not.toContain('<script>alert(1)</script>');
    expect(res.text).toContain('EU PPWR Compliance Dossier');
  });
});

describe('seeded procurement requests', () => {
  it('should_give_the_most_recommended_carton_the_most_requests', async () => {
    const logs = (await api.get('/api/audit/procurement-logs')).body as {
      idealLengthCm: number; idealWidthCm: number; idealHeightCm: number; requestCount: number;
    }[];
    const audit = (await api.post('/api/audit/batch').field('carrierId', 'eu-express')).body;
    const top = audit.fleetOptimization.recommendations[0].suggestedBox;
    const match = logs.find(
      l => l.idealLengthCm === top.lengthCm && l.idealWidthCm === top.widthCm && l.idealHeightCm === top.heightCm
    );
    expect(match).toBeDefined();
    expect(match!.requestCount).toBe(Math.max(...logs.map(l => l.requestCount)));
    expect(match!.requestCount).toBeGreaterThan(10);
  });

  it('should_not_recreate_a_request_once_the_carton_was_resolved_into_the_fleet', async () => {
    const before = (await api.get('/api/audit/procurement-logs')).body[0];
    await api.post('/api/audit/procurement-logs/resolve').send({
      idealLengthCm: before.idealLengthCm, idealWidthCm: before.idealWidthCm, idealHeightCm: before.idealHeightCm
    }).expect(200);
    const after = (await api.get('/api/audit/procurement-logs')).body;
    expect(after.some((l: { idealLengthCm: number }) => l.idealLengthCm === before.idealLengthCm && l.idealHeightCm === before.idealHeightCm)).toBe(false);
  });
});

describe('carrier updates', () => {
  it('should_preserve_girth_and_oversize_fields_that_the_client_does_not_send', async () => {
    const tiers = [{ maxBillableKg: 5, priceEur: 6 }];
    await api.put('/api/catalog/carriers/eu-express').send({
      name: 'EU Express', dimDivisor: 5000, overweightPerKgEur: 1, tiers,
      maxLengthPlusGirthCm: 300, girthFeeEur: 12, oversizeLengthCm: 120, oversizeFeeEur: 8
    }).expect(200);
    await api.put('/api/catalog/carriers/eu-express').send({
      name: 'EU Express', dimDivisor: 5000, overweightPerKgEur: 1, tiers
    }).expect(200);
    const carrier = (await api.get('/api/catalog')).body.carriers.find((c: { id: string }) => c.id === 'eu-express');
    expect(carrier.maxLengthPlusGirthCm).toBe(300);
    expect(carrier.girthFeeEur).toBe(12);
    expect(carrier.oversizeFeeEur).toBe(8);
  });
});

describe('documentation and batch audit', () => {
  it('should_document_the_real_carrier_route', async () => {
    const res = await anonymous().get('/api/docs');
    const paths = res.body.endpoints.map((e: { path: string }) => e.path).join(' ');
    expect(paths).toContain('/api/catalog/carriers/:id');
    expect(paths).not.toContain('PUT /api/carriers');
  });

  it('should_run_the_demo_batch_audit_off_the_event_loop_and_return_results', async () => {
    const res = await api.post('/api/audit/batch').field('carrierId', 'eu-express');
    expect(res.status).toBe(200);
    expect(res.body.orderCount).toBeGreaterThan(25);
    expect(res.body.fleetOptimization.recommendations.length).toBeLessThanOrEqual(2);
  });

  it('should_keep_health_responsive_while_a_batch_audit_runs', async () => {
    const audit = api.post('/api/audit/batch').field('carrierId', 'eu-express').then(r => r);
    const started = Date.now();
    const health = await anonymous().get('/api/health');
    expect(health.status).toBe(200);
    expect(Date.now() - started).toBeLessThan(1000);
    await audit;
  });

  it('should_hide_the_lan_address_from_unauthenticated_callers_in_production', async () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      expect((await anonymous().get('/api/network-info')).status).toBe(401);
    } finally {
      process.env.NODE_ENV = previous;
    }
  });
});

afterEach(() => {
  delete process.env.BOXFIT_ALLOW_DEMO_RESET;
});
