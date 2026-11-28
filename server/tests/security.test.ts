import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';

beforeEach(async () => {
  await request(app).post('/api/demo/reset');
});

describe('access control', () => {
  it.fails('SEC-RESET-UNAUTH should_reject_unauthenticated_reset_when_no_credentials', async () => {
    const res = await request(app).post('/api/demo/reset');
    expect([401, 403]).toContain(res.status);
  });

  it.fails('SEC-DELETE-UNAUTH should_reject_unauthenticated_delete_when_no_credentials', async () => {
    const res = await request(app).delete('/api/products/prod-whey-protein');
    expect([401, 403]).toContain(res.status);
  });

  it.fails('SEC-CARRIER-UNAUTH should_reject_unauthenticated_carrier_update_when_no_credentials', async () => {
    const res = await request(app).put('/api/carriers/eu-express').send({});
    expect([401, 403]).toContain(res.status);
  });

  it.fails('SEC-CORS should_not_allow_arbitrary_origin_when_cross_origin_request', async () => {
    const res = await request(app).get('/api/catalog').set('Origin', 'https://evil.example');
    expect(res.headers['access-control-allow-origin']).not.toBe('*');
  });

  it('should_expose_same_validation_on_both_mount_points_when_route_is_duplicated', async () => {
    const a = await request(app).post('/api/catalog/boxes').send({});
    const b = await request(app).post('/api/boxes').send({});
    expect(a.status).toBe(400);
    expect(b.status).toBe(400);
  });
});

describe('security headers', () => {
  it.fails('SEC-XPOWERED should_hide_x_powered_by_header', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it.fails('SEC-NOSNIFF should_send_x_content_type_options_nosniff', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it.fails('SEC-CSP should_send_content_security_policy', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['content-security-policy']).toBeDefined();
  });
});

describe('information disclosure', () => {
  it('should_return_https_url_in_network_info_when_requested', async () => {
    const res = await request(app).get('/api/network-info').expect(200);
    expect(res.body.fullUrl).toMatch(/^https:\/\//);
  });

  it('should_not_leak_stack_trace_when_json_body_is_malformed', async () => {
    const res = await request(app)
      .post('/api/pack')
      .set('Content-Type', 'application/json')
      .send('{"items": [');
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(res.body)).not.toMatch(/node_modules|at \w+ \(/);
  });
});

describe('injection', () => {
  it('should_reject_sql_payload_in_path_id_without_side_effects', async () => {
    const before = (await request(app).get('/api/catalog')).body.products.length;
    await request(app).delete("/api/products/x' OR '1'='1");
    const catalog = await request(app).get('/api/catalog');
    expect(catalog.body.products).toHaveLength(before);
  });

  it('should_return_xss_payload_as_json_string_not_html', async () => {
    const xss = '<img src=x onerror=alert(1)>';
    const res = await request(app)
      .post('/api/products')
      .send({ sku: 'XSS-1', name: xss, category: xss, lengthCm: 1, widthCm: 1, heightCm: 1, weightKg: 1 })
      .expect(201);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body.name).toBe(xss);
  });

  it('should_not_allow_path_traversal_in_sample_csv_route', async () => {
    const res = await request(app).get('/api/audit/sample-csv/../../../../etc/passwd');
    expect(res.status).toBe(404);
  });
});

describe('resource exhaustion', () => {
  it.fails('SEC-BODY-LIMIT should_reject_payload_larger_than_1mb_with_413', async () => {
    const big = { items: [{ productId: 'x'.repeat(2 * 1024 * 1024), quantity: 1 }], carrierId: 'c' };
    const res = await request(app).post('/api/pack').send(big);
    expect(res.status).toBe(413);
  });

  it.fails('SEC-UPLOAD-LIMIT should_reject_csv_upload_larger_than_5mb_with_413', async () => {
    const row = 'A1,UNKNOWN-SKU,1\n';
    const big = Buffer.from('order_id,sku,quantity\n' + row.repeat(400000));
    const res = await request(app).post('/api/audit/batch').attach('csvFile', big, 'big.csv');
    expect(res.status).toBe(413);
  });
});
