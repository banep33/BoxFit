# BoxFit 3D — E-Commerce 3D Cartonization & EU PPWR Fleet Optimizer

[![Tests](https://img.shields.io/badge/Vitest-182%2F182%20Passed-emerald)](#running-the-test-suite)
[![E2E](https://img.shields.io/badge/Selenium%20E2E-37%20Specs-blue)](#running-the-test-suite)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-blue)](#)
[![EU Regulation](https://img.shields.io/badge/EU%20PPWR-2025%2F40%20Compliant-indigo)](#eu-ppwr-compliance-regulation-eu-202540)

**BoxFit 3D** is a B2B SaaS web application built for e-commerce warehouses, 3PL fulfillment centers, and retailers. It solves two core operational and regulatory challenges:
1. **Volumetric (DIM) Weight & Packaging Costs:** Eliminates manual box guesswork, oversized cartons, carrier surcharges, and unnecessary cardboard waste.
2. **EU PPWR Compliance (Regulation (EU) 2025/40):** Enforces the **≤50% Empty Space Ratio** (Article 10 / Article 24) deterministically before cartons are sealed, while maintaining a persistent compliance register and exportable audit dossier.

---

## 🚀 Quick Start (Local Setup)

The application runs **100% locally** with zero external AI API dependencies and zero database installation required (embedded PostgreSQL via PGlite out of the box, or external PostgreSQL via `DATABASE_URL`).

### Prerequisites
- Node.js 20+ (Node.js 22+ recommended)
- npm 10+

### Installation & Run

```bash
# 1. Install all dependencies across workspaces (shared, engine, server, client, e2e)
npm install

# 2. Run both the backend API (port 3001) and frontend Vite HTTPS app (port 5173)
npm run dev
```

Open your browser at:
- **Main Application (Desktop & Mobile Auto-Detect):** 👉 **`https://localhost:5173`** *(self-signed dev HTTPS via `@vitejs/plugin-basic-ssl` so mobile cameras work over LAN)*
- **Phone Scanner QR Demo Page:** 👉 **`https://localhost:5173/testphone`**
- **Printable Warehouse Slips:** 👉 **`https://localhost:5173/slips.html`**
- **API Endpoint Directory:** 👉 **`http://localhost:3001/api/docs`**

> **Keyboard Shortcuts:** Press `Alt+1`, `Alt+2`, `Alt+3` to switch between **Fleet Audit**, **Pack Station**, and **Catalog & Tariffs**.

### Running the Test Suite & Benchmarks

```bash
npm run test:all      # Engine (73 tests) + Server API, features & security (109 tests) = 182 tests
npm test              # Pure 3D engine tests only (engine/tests/*.test.ts)
npm run test:server   # Express API, RBAC, multi-tenant, compliance & security tests (Supertest)
npm run test:e2e      # Selenium WebDriver E2E, WCAG 2.1 AA (axe-core) & runtime checks (37 tests, about 2.5 minutes)
npm run bench         # 3D packer & fleet audit benchmark (<1 ms avg per order)
npm run bench:load    # API concurrency load test (10–50 concurrent users)
```

Detailed test results, risk matrix, and benchmarks are documented in [`docs/QA_REPORT.md`](docs/QA_REPORT.md).

### Production Build

```bash
npm run build
```

---

## ⚙️ Configuration

| Variable | Scope | Purpose |
|---|---|---|
| `DATABASE_URL` | server | PostgreSQL connection string. When unset, an embedded PostgreSQL (**PGlite**) persists data under `BOXFIT_DATA_DIR/pgdata` with automatic schema creation (`server/src/storage/schema.postgres.sql`). Set `BOXFIT_PG_MEMORY=1` for RAM-only runs, and `BOXFIT_PG_SSL=1` for verified TLS (`no-verify` for self-signed hosts). |
| `BOXFIT_AUTH_SECRET` | server | HMAC-SHA256 secret for session JWTs. **Required** when `NODE_ENV=production`. |
| `BOXFIT_AUTH_MODE` | server | `optional` (development/demo default) allows direct browser access; `required` enforces authentication on every non-public API route. Production is always `required`. |
| `BOXFIT_ADMIN_EMAIL`, `BOXFIT_ADMIN_PASSWORD` | server | Bootstraps an initial admin account on startup. Outside production, three demo accounts (`admin@`, `manager@`, `packer@boxfit.local`, password `boxfit-demo` or `BOXFIT_DEMO_PASSWORD`) are seeded. |
| `BOXFIT_API_KEY` | server | Optional legacy shared integration key (`X-API-Key`). Per-tenant hashed API keys (`bfx_...`) are managed via `POST /api/api-keys`. |
| `BOXFIT_CORS_ORIGINS` | server | Comma-separated origin allowlist. Empty defaults to same-origin only (Vite / reverse proxy). |
| `BOXFIT_ALLOW_DEMO_RESET` | server | Set to `1` to allow `POST /api/demo/reset` in production (disabled by default). |
| `BOXFIT_RATE_PACK`, `BOXFIT_RATE_AUDIT`, `BOXFIT_RATE_LOGIN` | server | Per-minute rate limits for `/api/pack` (600), `/api/audit` (20), and `/api/auth/login` (10). |
| `BOXFIT_AUDIT_TIMEOUT_MS`, `BOXFIT_AUDIT_INLINE` | server | Worker thread timeout for batch audits (default `30000` ms) and optional inline override (`1`). |
| `BOXFIT_DATA_DIR`, `PORT` | server | Data directory (`pgdata`, `sampleOrders.csv`) and API listen port (`3001`). |
| `VITE_PORT`, `API_PORT` | client dev | Vite dev server port (`5173`) and proxied API port (`3001`). |

---

## 📦 Monorepo Architecture

```text
boxfit-3d/
├── shared/                      # Shared TypeScript interfaces across engine, server, and client
├── engine/                      # Pure, zero-dependency 3D cartonization & fleet optimizer
│   ├── src/
│   │   ├── geometry.ts          # AABB collisions, 65% support, crush limits, hazard conflict, diagonal fit
│   │   ├── packer3d.ts          # Extreme-Point 3D solver, poly mailers, diagonal placement, multi-box split
│   │   ├── costCalculator.ts    # DIM weight, sorted tiers, fuel %, oversize & length+girth surcharges, PPWR
│   │   ├── naiveBaseline.ts     # Deterministic manual picker simulation (1.85x buffer, +1 tier, multi-box)
│   │   └── fleetOptimizer.ts    # Log-dimension k-means clustering, incremental evaluation, swap suggestions
│   ├── bench/bench.mjs          # Engine performance benchmark suite
│   └── tests/                   # 73 Vitest unit & physics invariant tests (3 suites)
├── server/                      # Express REST API on PostgreSQL (PGlite embedded or pg Pool)
│   ├── src/
│   │   ├── app.ts               # Express app, Helmet, CORS, rate limiters, /api/docs, error handler
│   │   ├── auth.ts              # scrypt passwords, HS256 JWT, RBAC (packer < manager < admin), tenant isolation
│   │   ├── complianceReport.ts  # CWE-1236 safe CSV builder & print-ready HTML/PDF PPWR dossier
│   │   ├── storage/             # Repository interface, PostgreSQL implementation, sqlClient, schema.postgres.sql
│   │   ├── workers/             # Worker thread runner & worker for non-blocking batch fleet audits
│   │   ├── seedData.ts          # 502 SKUs (484 Olist + 18 demo), 17 containers, 2 carriers, 3 presets
│   │   ├── realData.ts          # Generated real order & product data from Olist public dataset
│   │   └── routes/              # /catalog, /pack, /audit, /demo, /auth, /users, /api-keys
│   ├── bench/load.mjs           # Concurrent API load benchmark
│   └── tests/                   # 109 Supertest API, feature, RBAC & security tests (3 suites)
├── client/                      # React 18 + Vite + Tailwind CSS (OKLCH light/dark) + Three.js / R3F + Recharts
│   ├── public/                  # Local vendored qrcode.min.js, slips.html, privacy.html, box.svg
│   └── src/
│       ├── components/
│       │   ├── BoxViewer3D.tsx         # Interactive WebGL 3D viewport (step lerp, diagonal rotation, X-Ray, Exploded)
│       │   ├── HandheldMobileView.tsx  # Mobile BYOD scanner (live camera + 3 threshold-guided packing modes)
│       │   ├── StepControls.tsx        # Play/Pause, step slider, Exploded view, X-Ray wireframe, camera reset
│       │   ├── PackKpiBar.tsx          # Total cost, savings, void ratio, and EU PPWR compliance badge
│       │   └── ComparisonCard.tsx      # "Today (Manual) vs. BoxFit 3D" + tailored box projection
│       └── pages/
│           ├── FleetAuditPage.tsx      # Default landing view: CSV batch audit, Recharts, procurement logs & PPWR export
│           ├── PackStationPage.tsx     # Live 3D pack station with 3 curated presets, SKU builder & Article 24 workflow
│           ├── CatalogPage.tsx         # Full CRUD for SKUs, rigid cartons, poly mailers & carrier tariffs/surcharges
│           └── TestPhonePage.tsx       # Public QR demo launcher (/testphone) for live phone scanner testing
├── e2e/                         # Selenium WebDriver E2E (POM), axe-core WCAG 2.1 AA & runtime leak tests (37 specs)
└── docs/
    ├── DATA_SOURCES.md          # Olist dataset attribution, methodology & assumptions
    ├── QA_REPORT.md             # Full QA, security, performance & accessibility report
    └── demo/real-orders-upload-sample.csv  # 200 real Olist orders ready for live CSV upload demos
```

---

## 🎯 Key Application Modules

### 1. Batch Fleet Audit & Catalog Optimizer *(Primary View)*
- **Real-Data Batch Simulation:** Evaluates 300 built-in real Olist orders or any user-uploaded CSV (up to 25,000 rows / 5,000 orders), executed off the event loop in a **Node.js Worker Thread**.
- **Combinatorial Dimension Discovery:** Uses deterministic log-dimension **k-means clustering** across high-void orders to recommend up to **2 complementary box dimensions**, detects unused **`redundantBoxCodes`** candidates for removal, and proposes a net **`swapSuggestion`**.
- **Field Procurement Requests (Article 24 Loop):** Aggregates deduplicated missing-carton requests logged from desktop pack stations and mobile terminals (`procurement_logs`) with occurrence counts and one-click catalog adoption (`+ Add to Fleet`) without ever polluting the standard fleet directly from packing stations.
- **Executive KPIs & Charts:** Projected monthly savings (scaled to 3,000 orders/mo), EU PPWR fail-rate reduction, average empty-space reduction, real cardboard weight saved, cost/void Recharts visualizations, and **"Inspect in 3D"** deep-link per order.
- **Compliance Exports (API):** `GET /api/audit/export-compliance-csv` (CWE-1236 formula-injection safe) and the print-ready `GET /api/audit/compliance-report` cover packed shipments, Article 24 exceptions, and open procurement gaps. The audit page does not show buttons for them in the demo build.

### 2. 3D Pack Station (Live Operational Solver)
- **Physics-Aware 3D Bin Packing:**
  - **Gravitational Support:** ≥65% bottom contact area required for elevated items.
  - **Rotations & Diagonal Fit:** 6-axis orthogonal rotations (or strictly 2 Y-axis rotations for `uprightOnly` bottles), plus **XZ diagonal placement** for long rigid items that cannot fit orthogonally.
  - **Fragility, Crush Limits & Hazard Separation:** Supports per-SKU `maxLoadAboveKg` crush limits, fragile top-only protection, and automatic multi-box partitioning for incompatible groups (e.g., `chemical` vs. `food`).
  - **Poly Mailers:** Flexible mailer routing (`containerType: 'mailer'`) with soft-goods compression (`compressible`) while blocking fragile and upright-only SKUs.
- **PPWR-First, Cost-Aware Selection:** Prioritizes EU PPWR-compliant containers (≤50% empty space), then minimizes total landed cost (`carton cost + carrier DIM tier + fuel surcharge + oversize & length+girth fees`), falling back to greedy multi-box splitting when needed.
- **Interactive 3D Viewport:** Smooth Three.js step-by-step placement animation, **Exploded View**, **X-Ray wireframe**, diagonal item orientation rendering, and hover/click sync with the bottom-up packing sequence.
- **Article 24 Operational Workflow:** When no standard box achieves ≤50% void, packs in the smallest physical shelf carton, logs a persistent Article 24 exception + procurement request, and allows an in-memory 3D preview of the tailored box without mutating the catalog.

### 3. Mobile Warehouse Terminal (`?mobile=1` & `/testphone`)
- Turns any smartphone into a BYOD warehouse scanner over HTTPS using `html5-qrcode` (full-frame sensor decoding + hardware `BarcodeDetector`).
- **Threshold-Guided Packing Modes:**
  - **Tight Fit (≥75% filled):** Full interactive 3D step-by-step guide starting from Step 1.
  - **Fast-Pick (51–74% filled, PPWR PASS):** A large shelf location (for example **B-2**), the carton code and the item checklist. No 3D guide is needed.
  - **PPWR Violation (>50% void, nothing fragile):** Counts as a **violation** in the audit. The screen shows what the parcel costs now against the ideal carton, the money lost per parcel and per 3,000 parcels, and a **Request this carton** button that sends the request to procurement.
  - **Article 24 exception (>50% void, fragile goods):** Allowed and logged as `EXEMPT_ART24` together with a shipment record.
- **Four ready-made scenarios:** `/testphone` shows one QR code per case (ORD-7510, ORD-0042, ORD-9041, ORD-3310). Scanning is silent, no sound is played.

### 4. Catalog & Carrier Tariffs
- Full CRUD for **Products/SKUs** (dimensions, weight, fragile, upright-only, compressible, crush limit, compatibility group, 3D color), **Carton & Poly Mailer Fleet** (active toggle, rigid vs. mailer), and **Carrier Tariffs** (DIM divisor, dynamic weight tiers, overweight rate, fuel surcharge %, oversize length & length+girth fees).

---

## ✅ Testing Notes

| Suite | Tests | Notes |
|---|---|---|
| Engine (`npm test`) | 73 | Physics invariants, mailers, diagonal fit (true body volume, no overlaps), crush limits, hazard groups, surcharges, fleet optimizer |
| Server (`npm run test:server`) | 109 | CRUD, validation, RBAC (401/403), tenant isolation, shipments, CSV formula injection, compliance report, seeded procurement requests, worker-thread audit |
| E2E (`npm run test:e2e`) | 37 | Selenium + axe-core (both themes, WCAG 2.1 AA), WebGL and focus checks, handheld flow, blocked camera |

- **Time:** the E2E suite went from about 6.5 minutes to about 2.5 by removing tests that repeated each other (one axe sweep over three screens in both themes replaces two separate axe tests, a screenshot-only capture test, two split and Article 24 tests that re-ran the same steps) and by cutting the repeated-click loops.
- **Isolation:** the E2E run starts its own API and Vite server on ports 3101 and 5273 with a temporary data directory, never touching your dev database. Rate limiting is switched off there (`BOXFIT_RATE_LIMIT_DISABLED=1`), otherwise the constant resets would trigger 429 responses.
- **Reset speed:** demo resets seed products with multi-row inserts, so each test starts from a clean state in about a quarter of a second.
- **Known gap:** there is no manual screen-reader test, and the E2E suite runs in headless Chrome only.

---

## 🔐 Security & Engineering Notes

A general backend, frontend and security checklist was used as a review lens (it is a reference list, not a list of requirements). What is covered in this codebase, and what is not:

- **Authentication and access control:** scrypt password hashes with a per-user salt, HS256 session tokens in `HttpOnly; SameSite=Lax` cookies (`Secure` over HTTPS and in production), role checks on every route (`packer < manager < admin`), per-tenant hashed API keys, and a tenant filter on every query. Login is rate limited and returns the same message for unknown users and wrong passwords. The browser UI itself has no login screen in this demo build, and the server accepts anonymous requests only when not in production.
- **Input and output:** Zod validation on all mutating routes, parameterized SQL only, CSV formula-injection protection on exports, HTML escaping in the compliance report, upload limits (10 MB, 25,000 rows), body size limit, and no stack traces in error responses.
- **Data integrity:** PostgreSQL constraints and composite keys per tenant, transactions for resets and request merging, idempotency keys on create routes, and crash recovery for the embedded database.
- **Performance:** batch audits run in a worker thread with a timeout, and the optimizer evaluates candidate cartons against cached results.
- **Known limits (stated honestly):** there is no MFA, no refresh tokens or token revocation list, no CSRF token (cookies are `SameSite=Lax`), no audit log of role changes, and no tenant-creation endpoint. A CSP for the static front end has to come from the hosting layer. Dependency audit findings in the dev toolchain (Vite and esbuild) need a Vite major upgrade. Carrier tariffs are illustrative, see [`docs/DATA_SOURCES.md`](docs/DATA_SOURCES.md).

---

## 🛡️ EU PPWR Compliance & Privacy

- **Regulation (EU) 2025/40 (Articles 10 & 24, Annex IV):** Empty space ratio must not exceed **50%**; paper, bubble wrap, and air pillows count as empty space. BoxFit 3D records packed shipments (`packed_shipments`), Article 24 exceptions (`ppwr_exceptions`), and fleet dimension gaps (`procurement_logs`) in PostgreSQL for market-surveillance audits.
- **Privacy & Security:** All assets (Archivo font, QR library) are served from the same origin with zero third-party CDNs or analytics (see [`client/public/privacy.html`](client/public/privacy.html)). API endpoints are protected with Helmet, strict CORS, rate limiting, Zod validation, `Idempotency-Key` replay protection, and PostgreSQL multi-tenant isolation (`tenant_id`).

---

## 📊 Data Sources & Transparency

The built-in catalog (**484 real products** + **18 curated demo SKUs**) and audit datasets (**300 built-in orders** + **200 upload-demo orders** in `docs/demo/real-orders-upload-sample.csv`) are derived from the **Olist Brazilian E-Commerce Public Dataset** (CC BY-NC-SA 4.0). Carton dimensions, carrier rate cards, and manual-packing baselines are illustrative; 3D packing, DIM/surcharge pricing, and fleet optimization execute live on any input or uploaded CSV. See [`docs/DATA_SOURCES.md`](docs/DATA_SOURCES.md) for full methodology and attribution.
