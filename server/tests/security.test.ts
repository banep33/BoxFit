import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRateLimiter } from '../src/security.js';
import { anonymous, api, API_KEY } from './helpers.js';

beforeEach(async () => {
  await api.post('/api/demo/reset');
});

describe('access control (shared API key)', () => {
  it.each([
    ['post', '/api/demo/reset'],
    ['delete', '/api/catalog/products/prod-whey-protein'],
    ['put', '/api/catalog/carriers/eu-express'],
    ['post', '/api/catalog/boxes']
  ] as const)('should_return_401_when_%s_%s_has_no_api_key', async (method, url) => {
    const res = await anonymous()[method](url).send({});
    expect(res.status).toBe(401);
  });

  it('should_return_401_when_api_key_is_wrong', async () => {
    const res = await anonymous().post('/api/demo/reset').set('x-api-key', 'nope');
    expect(res.status).toBe(401);
  });

  it('should_return_401_when_key_has_different_length', async () => {
    const res = await anonymous().post('/api/demo/reset').set('x-api-key', `${API_KEY}-extra`);
    expect(res.status).toBe(401);
  });

  it('should_allow_read_endpoints_without_api_key', async () => {
    await anonymous().get('/api/catalog').expect(200);
  });

  it('should_allow_pack_without_api_key_because_it_is_read_only', async () => {
    const catalog = (await anonymous().get('/api/catalog')).body;
    const res = await anonymous()
      .post('/api/pack')
      .send({
        items: [{ productId: catalog.products[0].id, quantity: 1 }],
        carrierId: catalog.carriers[0].id
      });
    expect(res.status).toBe(200);
  });

  it('should_not_expose_old_unprefixed_catalog_routes', async () => {
    const res = await api.post('/api/boxes').send({});
    expect(res.status).toBe(404);
  });

  it('should_not_send_cors_headers_when_origin_is_not_allowlisted', async () => {
    const res = await anonymous().get('/api/catalog').set('Origin', 'https://evil.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('production mode', () => {
  const previous = { env: process.env.NODE_ENV, key: process.env.BOXFIT_API_KEY };

  afterEach(() => {
    process.env.NODE_ENV = previous.env;
    process.env.BOXFIT_API_KEY = previous.key;
    delete process.env.BOXFIT_ALLOW_DEMO_RESET;
  });

  it('should_require_authentication_in_production_when_no_credentials_are_sent', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.BOXFIT_API_KEY;
    const res = await anonymous().delete('/api/catalog/products/prod-whey-protein');
    expect(res.status).toBe(401);
  });

  it('should_require_authentication_for_reads_in_production', async () => {
    process.env.NODE_ENV = 'production';
    const res = await anonymous().get('/api/catalog');
    expect(res.status).toBe(401);
  });

  it('should_block_demo_reset_in_production_even_with_valid_key', async () => {
    process.env.NODE_ENV = 'production';
    const res = await api.post('/api/demo/reset');
    expect(res.status).toBe(403);
  });

  it('should_allow_demo_reset_in_production_when_explicitly_enabled', async () => {
    process.env.NODE_ENV = 'production';
    process.env.BOXFIT_ALLOW_DEMO_RESET = '1';
    await api.post('/api/demo/reset').expect(200);
  });
});

describe('security headers', () => {
  it('should_hide_x_powered_by_header', async () => {
    const res = await api.get('/api/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('should_send_x_content_type_options_nosniff', async () => {
    const res = await api.get('/api/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('should_send_content_security_policy_with_frame_ancestors', async () => {
    const res = await api.get('/api/health');
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'self'");
  });
});

describe('information disclosure', () => {
  it('should_return_https_url_in_network_info_when_requested', async () => {
    const res = await api.get('/api/network-info').expect(200);
    expect(res.body.fullUrl).toMatch(/^https:\/\//);
  });

  it('should_not_leak_stack_trace_when_json_body_is_malformed', async () => {
    const res = await api
      .post('/api/pack')
      .set('Content-Type', 'application/json')
      .send('{"items": [');
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toMatch(/node_modules|at \w+ \(/);
  });

  it('should_return_json_404_when_endpoint_does_not_exist', async () => {
    const res = await api.get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error).toBeDefined();
  });
});

describe('injection', () => {
  it('should_reject_sql_payload_in_path_id_without_side_effects', async () => {
    const before = (await api.get('/api/catalog')).body.products.length;
    const res = await api.delete("/api/catalog/products/x' OR '1'='1");
    expect(res.status).toBe(404);
    const catalog = await api.get('/api/catalog');
    expect(catalog.body.products).toHaveLength(before);
  });

  it('should_return_xss_payload_as_json_string_not_html', async () => {
    const xss = '<img src=x onerror=alert(1)>';
    const res = await api
      .post('/api/catalog/products')
      .send({ sku: 'XSS-1', name: xss, category: xss, lengthCm: 1, widthCm: 1, heightCm: 1, weightKg: 1 })
      .expect(201);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body.name).toBe(xss);
  });

  it('should_not_allow_path_traversal_in_sample_csv_route', async () => {
    const res = await api.get('/api/audit/sample-csv/../../../../etc/passwd');
    expect(res.status).toBe(404);
  });
});

describe('resource exhaustion', () => {
  it('should_reject_payload_larger_than_1mb_with_413', async () => {
    const big = { items: [{ productId: 'x'.repeat(2 * 1024 * 1024), quantity: 1 }], carrierId: 'c' };
    const res = await api.post('/api/pack').send(big);
    expect(res.status).toBe(413);
  });

  it('should_reject_csv_upload_larger_than_5mb_with_413', async () => {
    const row = 'A1,UNKNOWN-SKU,1\n';
    const big = Buffer.from('order_id,sku,quantity\n' + row.repeat(400000));
    const res = await api.post('/api/audit/batch').attach('csvFile', big, 'big.csv');
    expect(res.status).toBe(413);
  });

  it('should_reject_csv_with_more_than_25000_rows_with_413', async () => {
    const csv = 'order_id,sku,quantity\n' + 'A1,UNKNOWN-SKU,1\n'.repeat(25_001);
    const res = await api.post('/api/audit/batch').attach('csvFile', Buffer.from(csv), 'rows.csv');
    expect(res.status).toBe(413);
  });

  it('should_reject_non_csv_upload_with_400', async () => {
    const res = await api
      .post('/api/audit/batch')
      .attach('csvFile', Buffer.from('MZ binary'), { filename: 'tool.exe', contentType: 'application/octet-stream' });
    expect(res.status).toBe(400);
  });

  it('should_reject_absurd_quantity_with_400_without_running_packer', async () => {
    const catalog = (await api.get('/api/catalog')).body;
    const started = Date.now();
    const res = await api.post('/api/pack').send({
      items: [{ productId: catalog.products[0].id, quantity: 1_000_000 }],
      carrierId: catalog.carriers[0].id
    });
    expect(res.status).toBe(400);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('should_reject_order_when_total_units_exceed_limit', async () => {
    const catalog = (await api.get('/api/catalog')).body;
    const items = catalog.products.slice(0, 3).map((p: { id: string }) => ({ productId: p.id, quantity: 400 }));
    const res = await api.post('/api/pack').send({ items, carrierId: catalog.carriers[0].id });
    expect(res.status).toBe(400);
  });

  it('should_answer_429_when_rate_limit_is_exceeded', async () => {
    delete process.env.BOXFIT_RATE_LIMIT_DISABLED;
    try {
      const limited = express();
      limited.use(createRateLimiter(2));
      limited.get('/', (_req, res) => res.json({ ok: true }));
      await request(limited).get('/').expect(200);
      await request(limited).get('/').expect(200);
      await request(limited).get('/').expect(429);
    } finally {
      process.env.BOXFIT_RATE_LIMIT_DISABLED = '1';
    }
  });
});

describe('idempotency', () => {
  const product = { sku: 'IDEMP-1', name: 'Idempotent', lengthCm: 1, widthCm: 1, heightCm: 1, weightKg: 1 };

  it('should_replay_first_response_when_same_idempotency_key_is_sent_twice', async () => {
    const first = await api.post('/api/catalog/products').set('Idempotency-Key', 'key-1').send(product).expect(201);
    const second = await api.post('/api/catalog/products').set('Idempotency-Key', 'key-1').send(product).expect(201);
    expect(second.body.id).toBe(first.body.id);
    expect(second.headers['idempotent-replayed']).toBe('true');
  });

  it('should_reject_oversized_idempotency_key', async () => {
    const res = await api.post('/api/catalog/products').set('Idempotency-Key', 'k'.repeat(200)).send(product);
    expect(res.status).toBe(400);
  });
});
