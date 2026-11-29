-- BoxFit 3D PostgreSQL schema (idempotent). Used by both the embedded PGlite driver and a real server (DATABASE_URL).

CREATE TABLE IF NOT EXISTS tenants (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('packer', 'manager', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'manager' CHECK (role IN ('packer', 'manager', 'admin')),
  key_hash TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS products (
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  length_cm DOUBLE PRECISION NOT NULL,
  width_cm DOUBLE PRECISION NOT NULL,
  height_cm DOUBLE PRECISION NOT NULL,
  weight_kg DOUBLE PRECISION NOT NULL,
  fragile BOOLEAN NOT NULL DEFAULT FALSE,
  upright_only BOOLEAN NOT NULL DEFAULT FALSE,
  color TEXT NOT NULL,
  compressible BOOLEAN NOT NULL DEFAULT FALSE,
  max_load_above_kg DOUBLE PRECISION,
  compatibility_group TEXT NOT NULL DEFAULT 'standard',
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, sku)
);

CREATE TABLE IF NOT EXISTS boxes (
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  length_cm DOUBLE PRECISION NOT NULL,
  width_cm DOUBLE PRECISION NOT NULL,
  height_cm DOUBLE PRECISION NOT NULL,
  max_weight_kg DOUBLE PRECISION NOT NULL,
  box_cost_eur DOUBLE PRECISION NOT NULL,
  cardboard_weight_kg DOUBLE PRECISION NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  container_type TEXT NOT NULL DEFAULT 'box' CHECK (container_type IN ('box', 'mailer')),
  max_thickness_cm DOUBLE PRECISION,
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, code)
);

CREATE TABLE IF NOT EXISTS carriers (
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  dim_divisor DOUBLE PRECISION NOT NULL,
  tiers_json JSONB NOT NULL,
  overweight_per_kg_eur DOUBLE PRECISION NOT NULL,
  meta_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS presets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  badge TEXT NOT NULL,
  carrier_id TEXT NOT NULL,
  items_json JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS procurement_logs (
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  timestamp TIMESTAMPTZ NOT NULL,
  used_box_code TEXT NOT NULL,
  void_space_pct DOUBLE PRECISION NOT NULL,
  ideal_length_cm DOUBLE PRECISION NOT NULL,
  ideal_width_cm DOUBLE PRECISION NOT NULL,
  ideal_height_cm DOUBLE PRECISION NOT NULL,
  potential_savings_eur DOUBLE PRECISION NOT NULL,
  status TEXT NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS procurement_logs_dims_idx
  ON procurement_logs (tenant_id, status, ideal_length_cm, ideal_width_cm, ideal_height_cm);

CREATE TABLE IF NOT EXISTS ppwr_exceptions (
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  timestamp TIMESTAMPTZ NOT NULL,
  box_code TEXT NOT NULL,
  void_space_pct DOUBLE PRECISION NOT NULL,
  reason TEXT NOT NULL,
  carrier_id TEXT NOT NULL,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS packed_shipments (
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  timestamp TIMESTAMPTZ NOT NULL,
  box_codes_json JSONB NOT NULL,
  box_count INTEGER NOT NULL,
  total_cost_eur DOUBLE PRECISION NOT NULL,
  void_space_pct DOUBLE PRECISION NOT NULL,
  ppwr_status TEXT NOT NULL CHECK (ppwr_status IN ('PASS', 'EXEMPT_ART24', 'VIOLATION')),
  exception_id TEXT,
  reason TEXT,
  carrier_id TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('desktop', 'mobile', 'api')),
  operator_id TEXT,
  cardboard_saved_kg DOUBLE PRECISION NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS packed_shipments_time_idx ON packed_shipments (tenant_id, timestamp DESC);
