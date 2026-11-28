# BoxFit 3D — E-Commerce 3D Cartonization & EU PPWR Fleet Optimizer

[![Tests](https://img.shields.io/badge/Vitest-5%2F5%20Passed-emerald)](#)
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

### Production Build

```bash
npm run build
```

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
├── server/         # Express REST API with sql.js WASM SQLite persistence
│   ├── data/                  # SQLite database (boxfit.sqlite) & sampleOrders.csv
│   └── src/
│       ├── db.ts              # sql.js schema, repositories & persistence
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
- **One-Click Box Adoption:** Click *"Add This Box to Active Catalog"* to instantly insert the recommended box into SQLite and re-audit the fleet.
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
