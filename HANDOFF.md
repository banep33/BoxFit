# BoxFit 3D — Comprehensive Project Handoff & Technical Context

> **Date:** November 28, 2026  
> **Repository:** `https://github.com/xStefke/std-pbdj.git`  
> **Active Working Branch:** `feature/packing-thresholds-and-audit`  
> **Target Audience:** Incoming AI model / Developer continuing work on BoxFit 3D  

---

## 1. Executive Summary & Product Vision

**BoxFit 3D** is a specialized B2B industrial packaging intelligence and 3D cartonization platform built for e-commerce warehouses and 3PL fulfillment centers.

### Primary Problem Solved
Under the **EU Packaging and Packaging Waste Regulation (EU PPWR 2025/40)**, e-commerce shipments must not exceed **50% void space** (empty air inside cartons). Regulators enforce strict fines, and carriers apply hefty Dimensional Weight (DIM) surcharges.

### BoxFit 3D Capabilities
1. **Interactive 3D Packing Station (Desktop):** Step-by-step visual packing instructions with item orientation constraints (e.g., fragile top-only, upright-only) and real-time DIM carrier cost optimization.
2. **Warehouse Mobile Terminal (Phone):** Fast camera QR/barcode scanner over HTTPS with smart threshold guidance (fast-pick vs. 3D puzzle steps).
3. **Batch Fleet Audit & Catalog Optimizer:** Analyzes historical order CSVs, generates void space distribution charts (Recharts), identifies catalog dimension gaps, and calculates projected monthly savings.
4. **EU PPWR Article 24 (Član 24) Exception & Procurement Logging:** When an order cannot legally achieve $\le 50\%$ void space with standard boxes, it assigns the best available box from stock, issues a customs exception certificate, and records the ideal box dimensions into a central procurement log.

---

## 2. Monorepo Architecture

The project is structured as an npm workspaces monorepo:

```
boxfit-3d/
├── shared/                 # Shared TypeScript interfaces and types
│   ├── src/types.ts        # BoxType, Product, PlacedItem, PackResponse, etc.
│   └── package.json
├── engine/                 # Pure TypeScript 3D Cartonization & Math Engine
│   ├── src/packer3d.ts     # 3D bin packing, stability, rotation, PPWR validation
│   └── src/index.ts
├── server/                 # Express REST API on PostgreSQL (embedded PGlite or DATABASE_URL)
│   ├── src/storage/        # Repository interface + PostgreSQL implementation + schema.postgres.sql (tenant-scoped tables)
│   ├── src/auth.ts         # Users, roles (packer/manager/admin), session tokens, API keys
│   ├── src/seedData.ts     # Default 6 standard boxes, catalog items, carriers
│   ├── src/routes/
│   │   ├── catalog.ts      # GET /api/catalog, box & product CRUD
│   │   ├── pack.ts         # POST /api/pack (calls engine/packer3d)
│   │   ├── audit.ts        # POST /api/audit/batch, /api/audit/log-ideal-box, /api/audit/procurement-logs
│   │   └── demo.ts         # POST /api/demo/reset, GET /api/demo/presets
│   └── data/               # Embedded PostgreSQL data (pgdata) and sampleOrders.csv
└── client/                 # React 18 + Vite (HTTPS with basic-ssl) + Tailwind CSS
    ├── src/components/
    │   ├── BoxViewer3D.tsx         # Three.js canvas (@react-three/fiber, @react-three/drei)
    │   ├── HandheldMobileView.tsx  # Mobile terminal flow (Scan -> Manifest -> Pack)
    │   ├── ComparisonCard.tsx      # Naive manual box vs. BoxFit 3D savings
    │   ├── PackKpiBar.tsx          # Real-time cost, void space, PPWR compliance bar
    │   └── StepControls.tsx        # Stepper navigation (Korak 1 od N)
    ├── src/pages/
    │   ├── PackStationPage.tsx     # Primary desktop packing station
    │   ├── FleetAuditPage.tsx      # Batch CSV audit, fleet recommendations & procurement logs
    │   └── CatalogPage.tsx         # Active box fleet & product management
    ├── public/slips.html           # Printable warehouse slips with QR codes for live demo
    └── vite.config.ts              # Basic-SSL HTTPS enabled for mobile camera access
```

---

## 3. Git Branches & Current Working State

- **`main`**: Pushed to remote origin. Contains clean base code.
- **`feature/packing-thresholds-and-audit`** (**ACTIVE WORKING BRANCH**):
  Contains all latest operational features and bug fixes:
  - Commit `971444d`: *"fix: pack in available shelf box and log procurement request without polluting catalog"*
  - Commit `e468c3f`: *"fix: restore full-frame camera scanning without aspect distortion or restrictive qrbox"*
  - Commit `f666056`: *"fix: persist uploaded CSV dataset across fleet audit & square QR code scanning reticle"*
  - Commit `6d42142`: *"feat: packing guidance thresholds, rapid camera scanner, and Article 24 procurement logging"*
- **`feature/full-design-redesign`**: Branch created by user/teammate for UI theme/cockpit colors. Do not overwrite their branch.

---

## 4. Key Business Logic & Thresholds (DO NOT BREAK)

### A. Threshold-Based Mobile Packing Flow (`HandheldMobileView.tsx`)
1. **Case 1: Popunjenost $\ge 75\%$ (Tight Fit / Tesno pakovanje):**
   - The items tightly fit into the carton.
   - **Full 3D Viewer (`BoxViewer3D`)** is displayed with step-by-step guidance (`Korak X od Y`, layer height $y$, item orientation, fragile warnings).
2. **Case 2: Popunjenost $< 75\%$ & Prazan prostor $\le 50\%$ (Fast-Pick Mode / Brzo pakovanje):**
   - The box has plenty of room, so forcing the worker to step through 3D puzzle steps slows them down.
   - Shows prominent Box code (e.g. **`BOX-FLAT`**), Shelf location (e.g. **`Polica B-2`**), checklist of items, and a 1-click confirmation button `✅ Potvrdi: Brzo Spakovano`. Worker has an optional toggle `👁️ Prikaži 3D model` if they wish to inspect.
3. **Case 3: Prazan prostor $> 50\%$ (EU PPWR Violation – Član 24):**
   - No standard box satisfies $\le 50\%$ void space.
   - System assigns the **smallest available physical box from stock** (e.g. `BOX-L`, Polica C-1).
   - Calculates the **ideal recommended box dimension** (e.g. $46 \times 36 \times 20\text{ cm}$) and logs it to `procurement_logs` via `POST /api/audit/log-ideal-box`.
   - Worker confirms with `✅ Potvrdi: Spakovano u BOX-L (Član 24 Izuzetak)`.

### B. Catalog Preservation vs. Article 24 Logging (`PackStationPage.tsx`)
- **Crucial Rule:** The packing station worker must **NEVER permanently insert one-off rescue boxes into the standard warehouse fleet**!
- The warehouse physical stock has exactly **6 standard boxes**:
  - `BOX-XS` ($20 \times 15 \times 10\text{ cm}$)
  - `BOX-S` ($28 \times 20 \times 12\text{ cm}$)
  - `BOX-M` ($35 \times 25 \times 15\text{ cm}$)
  - `BOX-FLAT` ($40 \times 30 \times 12\text{ cm}$)
  - `BOX-L` ($44 \times 34 \times 26\text{ cm}$)
  - `BOX-XL` ($54 \times 40 \times 32\text{ cm}$)
- In `PackStationPage.tsx`:
  - Button `📦 Pakuj u BOX-L + Član 24 Izuzetak` packs the order in `BOX-L` and records the customs exception.
  - Button `📝 Pošalji Zahtev Nabavci & 3D Test` logs the ideal dimension into `procurement_logs` and temporarily previews it in 3D in-memory (`isPreviewingTailoredBox = true`) without mutating the database catalog!

### C. Fleet Audit CSV Persistence (`FleetAuditPage.tsx`)
- `FleetAuditPage` maintains `uploadedFile: File | null` in state.
- When an uploaded CSV is active:
  - Carrier switches and box additions **re-run against the uploaded CSV**, not the dummy dataset!
  - Header displays a badge `Aktivan CSV: filename.csv (X naloga)` with a `✕ Vrati Demo` button to reset to the 120 demo orders.
  - Displays the table: **"Zahtevi za Novim Ambalažama sa Terena (Član 24 PPWR)"** fetched from `/api/audit/procurement-logs` with a `+ Dodaj u Flotu` action for management.

### D. Mobile Camera Scanner Configuration (`html5-qrcode`)
- **No CSS `object-fit: cover` on `<video>`**: `html5-qrcode` calculates coordinates based on DOM client dimensions. Forcing `object-fit: cover` distorts video aspect ratio (16:9 compressed into square), ruining QR corner finder pattern ratios.
- **Full-Frame Sensor Decoding**: `qrbox` is omitted from `qrScanner.start(...)` so the detector decodes the entire frame instantly without coordinate misalignment.
- **Visual Reticle**: The square targeting frame with 4 neon corner brackets `[   ]` and scanning laser is rendered as a clean overlay in React.
- **Hardware Acceleration**: `useBarCodeDetectorIfSupported: true` delegates to native browser C++ barcode decoding.

---

## 5. Development Server & Live Endpoints

- **Frontend (Vite HTTPS):** `https://localhost:5173/` and `https://172.20.10.6:5173/`
- **Backend API (Express):** `http://localhost:3001` (proxied by Vite via `/api`)
- **Printable Demo Slips:** `https://localhost:5173/slips.html`
- **Dev Task:** Background task running `npm run dev`.

### Useful Verification Commands
- Check git branch & status:
  `git status ; git log -n 3 --oneline`
- Rebuild monorepo (Windows sandbox rule: use BypassSandbox true):
  `npm run build`
- Reset database to clean 6 standard boxes:
  `node -e "fetch('http://localhost:3001/api/demo/reset', { method: 'POST' })"`
- Query active catalog boxes:
  `node -e "fetch('http://localhost:3001/api/catalog').then(r=>r.json()).then(d=>console.log(d.boxes.map(b=>b.code)))"`
- Query field procurement logs:
  `node -e "fetch('http://localhost:3001/api/audit/procurement-logs').then(r=>r.json()).then(d=>console.log(d))"`

---

## 6. Next Recommended Steps for Incoming Model

1. Keep all future work on the feature branch or align with `feature/full-design-redesign` if the user wants to merge the teammate's UI styling.
2. Maintain standard warehouse box purity (never auto-create permanent boxes from packing stations).
3. Do not push to remote `origin main` unless the user explicitly asks to push.
