# BoxFit 3D — E-Commerce 3D Cartonization & EU PPWR Fleet Optimizer

[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-blue)](#)
[![EU Regulation](https://img.shields.io/badge/EU%20PPWR-2025%2F40%20Compliant-indigo)](#)

**BoxFit 3D** is a B2B SaaS web application designed for e-commerce warehouses, 3PL fulfillment centers, and retailers. It solves two critical logistics problems:
1. **Volumetric (DIM) Weight & Packaging Costs:** Eliminates guess-based box selection and over-sized cardboard.
2. **EU PPWR Regulation (Regulation (EU) 2025/40):** Enforces the **≤50% Empty Space Ratio** (void space) limit, preventing heavy regulatory penalties.

---

## 🚀 Quick Start (Local Setup)

The application runs **100% locally** with zero external AI API dependencies.

### Prerequisites
- Node.js 20+ (Node.js 22+ recommended)
- npm 10+

### Installation & Run

```bash
# 1. Install all dependencies across workspaces (shared, engine, server, client)
npm install

# 2. Run both the backend server (port 3001) and frontend Vite app (port 5173)
npm run dev
```

Open your browser at:
👉 **`http://localhost:5173`**

### Running the Test Suite

```bash
npm test
```
Runs the full verification suite testing 0 AABB collisions, 100% boundary limits, ≥65% gravitational support, fragile item protection, and <30ms compute performance over 120 orders.

Other suites (details and results in `docs/QA_REPORT.md`):

```bash
npm run test:server   # API, security and idempotency tests (Supertest)
npm run test:e2e      # Selenium end to end, accessibility (axe) and runtime checks
npm run bench         # packer benchmark
npm run bench:load    # API load test with 10 to 50 concurrent users
```

### Production Build

```bash
npm run build
```

### Configuration

| Variable | Where | Purpose |
|---|---|---|
| `DATABASE_URL` | server | PostgreSQL connection string. When unset, an embedded PostgreSQL (PGlite) stores data under `BOXFIT_DATA_DIR/pgdata`, so no database install is needed in development. The schema is `server/src/storage/schema.postgres.sql` and is applied on start. `BOXFIT_PG_MEMORY=1` keeps the embedded database in RAM, `BOXFIT_PG_SSL=1` enables verified TLS for a hosted server (`no-verify` skips certificate checks, only for self-signed hosts). |
| `BOXFIT_AUTH_SECRET` | server | HMAC secret for session tokens. Required when `NODE_ENV=production`. |
| `BOXFIT_AUTH_MODE` | server | `optional` (development default) lets anonymous requests act as the default admin; `required` always demands a login. Production is always `required`. |
| `BOXFIT_ADMIN_EMAIL`, `BOXFIT_ADMIN_PASSWORD` | server | Creates a first admin account on start. Outside production three demo accounts (`admin@`, `manager@`, `packer@boxfit.local`, password `boxfit-demo` or `BOXFIT_DEMO_PASSWORD`) are seeded. |
| `BOXFIT_API_KEY` | server | Optional legacy shared key (`X-API-Key`) that acts as an admin of the default tenant. Per-tenant integration keys are created by admins through `POST /api/api-keys`. |
| `BOXFIT_CORS_ORIGINS` | server | Comma separated allowlist. Empty means same origin only (the Vite proxy or a reverse proxy). |
| `BOXFIT_ALLOW_DEMO_RESET` | server | Set to `1` to allow `POST /api/demo/reset` in production (disabled by default). |
| `BOXFIT_RATE_PACK`, `BOXFIT_RATE_AUDIT` | server | Requests per minute per client for `/api/pack` (600) and `/api/audit` (20). |
| `BOXFIT_DATA_DIR`, `PORT` | server | Data directory (embedded database, sample CSV) and listen port. |
| `VITE_PORT`, `API_PORT` | client dev | Dev server port and the API port its proxy targets. |

Sample data comes from a real public dataset, see `docs/DATA_SOURCES.md`.

The app sets one HttpOnly session cookie after sign-in and no tracking cookies, loads its font and QR library from its own origin and runs no analytics (see `client/public/privacy.html`). Theme and the Article 24 exception log are stored in `localStorage`. `Ctrl+K` opens the command menu, `Alt+1/2/3` switches pages.

---

## 📦 Monorepo Architecture

```text
boxfit-3d/
├── shared/         # Common TypeScript interfaces & types across client, server, and engine
├── engine/         # Pure, zero-dependency 3D bin-packing & fleet optimization engine
│   ├── src/
│   │   ├── geometry.ts        # AABB collisions, support threshold (65%), rotations, fragility
│   │   ├── packer3d.ts        # Extreme-Point 3D solver & greedy multi-box split
│   │   ├── costCalculator.ts  # DIM pricing, carrier tiers, void %, EU PPWR compliance
│   │   ├── naiveBaseline.ts   # Deterministic human packing simulation (1.85x buffer, +1 tier)
│   │   └── fleetOptimizer.ts  # Batch simulation, void distribution & optimal box generation
│   └── tests/
│       └── engine.test.ts     # Vitest verification suite (120 orders stress test)
├── server/         # Express REST API on PostgreSQL (PGlite embedded or DATABASE_URL)
│   ├── data/                  # Embedded database (pgdata) & sampleOrders.csv
│   └── src/
│       ├── storage/           # Repository interface, PostgreSQL implementation, schema.postgres.sql
│       ├── auth.ts            # scrypt passwords, HS256 session tokens, RBAC (packer/manager/admin)
│       ├── seedData.ts        # 18 SKUs, 6 boxes, 2 carriers, 4 presets, 120 CSV generator
│       └── routes/            # /catalog, /pack, /audit, /demo
└── client/         # React 18 + Vite + Tailwind CSS + Three.js / R3F + Recharts
    └── src/
        ├── components/
        │   ├── BoxViewer3D.tsx    # Interactive Three.js 3D viewport with smooth lerp animation
        │   ├── StepControls.tsx   # Play/Pause, step slider, Exploded view, X-Ray wireframe
        │   ├── PackKpiBar.tsx     # Total cost, savings, void space, and PPWR badge
        │   └── ComparisonCard.tsx # "Today (Manual) vs. BoxFit 3D" live comparison
        └── pages/
            ├── PackStationPage.tsx# Live 3D pack station with 4 presets & SKU builder
            ├── FleetAuditPage.tsx # CSV batch simulator, Recharts & 1-click box adoption
            └── CatalogPage.tsx    # Full CRUD management for SKUs, boxes, and carrier tariffs
```

---

## 🎯 Key Application Modules

### 1. 3D Pack Station (Live Operational Solver)
- **Extreme-Point 3D Packing:** Places items respecting gravity (≥65% bottom contact area required), 6-axis rotations (or strictly 2 Y-axis rotations for `uprightOnly` bottles), and non-fragile item rules.
- **Cost-Aware Box Selection:** Selects the lowest total cost box (`box carton cost + courier DIM shipping rate`), falling back to an intelligent greedy split if order exceeds single carton capacity.
- **Interactive 3D Viewport:**
  - Real-time step-by-step packing animation.
  - **Exploded View toggle** to inspect internal item layers.
  - **X-Ray Box wireframe toggle** to see through carton walls.
  - Hover and click synchronization between 3D objects and the step-by-step guide.
- **"Today (Manual) vs. BoxFit 3D" Comparison:** Shows immediate savings, void space reduction, and PPWR pass/fail status.

### 2. Batch Fleet Audit (Fleet Gap Optimizer)
- Simulates historical warehouse orders (built-in 120 realistic sample orders or user-uploaded CSV).
- **Discovers Catalog Dimension Gaps:** Detects problematic void clusters (e.g. gap between Box M and Box L) and algorithms suggest 1-2 new standard dimensions.
- **One-Click Box Adoption:** Click *"Add This Box to Active Catalog"* to instantly insert the recommended box into the catalog database and re-audit the fleet.
- **Executive KPIs:**
  - Projected Monthly Savings (scaled to 3,000 orders/mo).
  - EU PPWR violation reduction (e.g., 42% down to 6%).
  - Average void space reduction.
  - Cardboard waste saved in kilograms.
- **"Inspect in 3D" action:** Jump directly from the batch table into the 3D Pack Station for any order.

### 3. Catalog & Tariffs
- CRUD interface for Products/SKUs, Boxes, and Carrier Tariffs.
- Modifications immediately update the database and reflect live in calculations.

---

## 🛡️ EU PPWR Compliance (Regulation (EU) 2025/40)

Under Article 24 of EU PPWR 2025/40, e-commerce packaging must ensure an **Empty Space Ratio ≤ 50%**.
Paper cushioning, bubble wrap, and void fill are treated as empty space. BoxFit 3D ensures compliance deterministically before cartons are sealed.

---

## 📜 Demo Transparency Notice

*Demo SKU catalog and 120 sample orders are simulated data. 3D packing, DIM pricing, and fleet optimization run live on any input or uploaded CSV.*
