import React, { useState, useEffect, lazy, Suspense } from 'react';
import { FleetAuditPage } from './pages/FleetAuditPage.js';
import { MobileTerminalModal } from './components/MobileTerminalModal.js';
import { HandheldMobileView } from './components/HandheldMobileView.js';
import { resetDemoData, packOrderApi, fetchCatalog, fetchPresets } from './api/client.js';
import { OrderItemInput, PackResponse } from '@boxfit/shared';
import { Box, Layers, BarChart3, Database, RotateCcw, Smartphone, QrCode } from 'lucide-react';

// Lazy-load heavy pages to reduce initial bundle load & startup lag
const PackStationPage = lazy(() => import('./pages/PackStationPage.js').then(m => ({ default: m.PackStationPage })));
const CatalogPage = lazy(() => import('./pages/CatalogPage.js').then(m => ({ default: m.CatalogPage })));

export function App() {
  const [activeTab, setActiveTab] = useState<'pack' | 'audit' | 'catalog'>('audit');
  const [inspectOrderItems, setInspectOrderItems] = useState<OrderItemInput[] | undefined>();
  const [inspectCarrierId, setInspectCarrierId] = useState<string | undefined>();
  const [inspectOrderId, setInspectOrderId] = useState<string | undefined>();
  const [isResetting, setIsResetting] = useState<boolean>(false);

  // Mobile Handheld State
  const [isMobileModalOpen, setIsMobileModalOpen] = useState<boolean>(false);
  const [isHandheldMode, setIsHandheldMode] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth < 768 || window.location.search.includes('mobile');
    }
    return false;
  });
  const [handheldPackRes, setHandheldPackRes] = useState<PackResponse | null>(null);
  const [handheldOrderId, setHandheldOrderId] = useState<string>(() => {
    return new URLSearchParams(window.location.search).get('orderId') || 'ORD-2026-0042';
  });
  const [modalOrderId, setModalOrderId] = useState<string>('ORD-2026-0042');
  const [modalPresetId, setModalPresetId] = useState<string | null>('preset-wellness');

  // Auto-detect if opened directly on a mobile screen or via ?mobile query
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 768 || window.location.search.includes('mobile')) {
        setIsHandheldMode(true);
      }
    };
    window.addEventListener('resize', handleResize);

    // Auto-redirect to HTTPS on LAN so live camera is allowed by mobile browsers
    if (
      window.location.protocol === 'http:' &&
      window.location.hostname !== 'localhost' &&
      window.location.hostname !== '127.0.0.1'
    ) {
      window.location.href = window.location.href.replace('http:', 'https:');
    }

    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Pre-load a sample order only when in handheld mode
  useEffect(() => {
    if (!isHandheldMode) return;
    async function loadHandheldDefault() {
      try {
        const [cat, presets] = await Promise.all([fetchCatalog(), fetchPresets()]);
        const params = new URLSearchParams(window.location.search);
        const presetParam = params.get('preset');
        const orderParam = params.get('orderId');

        if (orderParam) {
          setHandheldOrderId(orderParam);
        }

        let items: OrderItemInput[] = [];
        let carrierId = cat.carriers[0]?.id || 'eu-express';

        const matched = presets.find(p => p.id === presetParam);
        if (matched) {
          items = matched.items;
          carrierId = matched.carrierId;
        } else if (presets.length > 0) {
          items = presets[0].items;
          carrierId = presets[0].carrierId;
        } else if (cat.products.length >= 3) {
          items = [
            { productId: cat.products[0].id, quantity: 1 },
            { productId: cat.products[1].id, quantity: 1 },
            { productId: cat.products[4].id, quantity: 1 }
          ];
        }

        if (items.length > 0) {
          const res = await packOrderApi({ items, carrierId });
          setHandheldPackRes(res);
        }
      } catch (e) {}
    }
    loadHandheldDefault();
  }, [isHandheldMode]);

  const handleInspectIn3D = (items: OrderItemInput[], carrierId: string, orderId?: string) => {
    setInspectOrderItems(items);
    setInspectCarrierId(carrierId);
    setInspectOrderId(orderId);
    setActiveTab('pack');
  };

  const handleResetData = async () => {
    if (!confirm('Reset all demo data to default catalog (18 SKU, 11 Boxes, 2 Carriers, 120 orders)?')) return;
    try {
      setIsResetting(true);
      await resetDemoData();
      setTimeout(() => {
        window.location.reload();
      }, 700);
    } catch (err: any) {
      alert('Error resetting demo data: ' + err.message);
      setIsResetting(false);
    }
  };

  const handleScanNextHandheldOrder = async () => {
    try {
      const [cat, presets] = await Promise.all([fetchCatalog(), fetchPresets()]);
      const nextNum = Math.floor(1000 + Math.random() * 9000);
      setHandheldOrderId(`ORD-2026-${nextNum}`);

      let items: OrderItemInput[] = [];
      let carrierId = cat.carriers[0]?.id || 'eu-express';

      if (presets.length > 0) {
        const randomPreset = presets[Math.floor(Math.random() * presets.length)];
        items = randomPreset.items;
        carrierId = randomPreset.carrierId;
      } else {
        const count = 2 + Math.floor(Math.random() * 3);
        const used = new Set<number>();
        while (items.length < count) {
          const idx = Math.floor(Math.random() * cat.products.length);
          if (!used.has(idx)) {
            used.add(idx);
            items.push({ productId: cat.products[idx].id, quantity: 1 });
          }
        }
      }

      const res = await packOrderApi({ items, carrierId });
      setHandheldPackRes(res);
    } catch (e) {}
  };

  if (isHandheldMode) {
    return (
      <div className="h-[100dvh] w-full bg-slate-950 text-white flex flex-col antialiased overflow-hidden">
        <HandheldMobileView
          packResponse={handheldPackRes}
          orderId={handheldOrderId}
          onScanNextOrder={handleScanNextHandheldOrder}
          onExitMobileMode={() => setIsHandheldMode(false)}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 font-sans antialiased">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-2">
          {/* Logo & Product Title */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white shadow-sm">
              <Box className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-extrabold text-base tracking-tight text-slate-900">
                  BoxFit <span className="text-indigo-600">3D</span>
                </span>
                <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-indigo-100 text-indigo-700">
                  PPWR 2025/40
                </span>
              </div>
              <p className="text-[10px] text-slate-500 font-medium leading-none hidden sm:block">
                E-Commerce 3D Cartonization & Fleet Optimizer
              </p>
            </div>
          </div>

          {/* Desktop Nav Tabs — Fleet Audit first (primary landing) */}
          {!isHandheldMode && (
            <nav className="hidden md:flex items-center gap-1 bg-slate-100/90 p-1 rounded-xl border border-slate-200/80">
              <button
                onClick={() => setActiveTab('audit')}
                data-testid="nav-audit"
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  activeTab === 'audit'
                    ? 'bg-white text-indigo-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Batch Fleet Audit</span>
              </button>

              <button
                onClick={() => setActiveTab('pack')}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  activeTab === 'pack'
                    ? 'bg-white text-indigo-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>3D Pack Station</span>
              </button>

              <button
                onClick={() => setActiveTab('catalog')}
                data-testid="nav-catalog"
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  activeTab === 'catalog'
                    ? 'bg-white text-indigo-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Database className="w-3.5 h-3.5" />
                <span>Catalog & Tariffs</span>
              </button>
            </nav>
          )}

          {/* Top Right Action Buttons */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Mobile Terminal QR Button */}
            <button
              onClick={() => setIsMobileModalOpen(true)}
              data-testid="open-mobile-modal"
              className="flex items-center gap-1.5 text-xs font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 px-3 py-1.5 rounded-lg transition-all border border-indigo-200 shadow-sm"
              title="Connect Phone or Zebra Scanner terminal via QR code"
            >
              <QrCode className="w-3.5 h-3.5 text-indigo-600" />
              <span>Mobile Picker</span>
            </button>

            {/* Reset Demo Button */}
            <button
              onClick={handleResetData}
              data-testid="reset-demo"
              aria-label="Reset demo data"
              disabled={isResetting}
              className="flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 bg-slate-100 hover:bg-slate-200/80 px-2.5 py-1.5 rounded-lg transition-colors border border-slate-200"
              title="Reset catalog and orders to default state"
            >
              <RotateCcw className={`w-3 h-3 ${isResetting ? 'animate-spin' : ''}`} />
              <span className="hidden lg:inline">Reset</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-3 sm:p-5">
        {activeTab === 'audit' && (
          <FleetAuditPage onInspectOrder={handleInspectIn3D} />
        )}
        {activeTab === 'pack' && (
          <Suspense fallback={
            <div className="flex items-center justify-center h-96 text-slate-400 text-sm font-medium">
              <div className="flex flex-col items-center gap-3">
                <div className="w-8 h-8 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
                <span>Loading 3D Pack Station...</span>
              </div>
            </div>
          }>
            <PackStationPage
              initialOrderItems={inspectOrderItems}
              initialCarrierId={inspectCarrierId}
              initialOrderId={inspectOrderId}
              onClearInitialOrder={() => {
                setInspectOrderItems(undefined);
                setInspectCarrierId(undefined);
                setInspectOrderId(undefined);
              }}
              onBackToAudit={() => setActiveTab('audit')}
              onOpenMobileModal={(orderId, presetId) => {
                if (orderId) setModalOrderId(orderId);
                if (presetId !== undefined) setModalPresetId(presetId);
                setIsMobileModalOpen(true);
              }}
            />
          </Suspense>
        )}
        {activeTab === 'catalog' && (
          <Suspense fallback={
            <div className="flex items-center justify-center h-96 text-slate-400 text-sm font-medium">
              <div className="flex flex-col items-center gap-3">
                <div className="w-8 h-8 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
                <span>Loading Catalog...</span>
              </div>
            </div>
          }>
            <CatalogPage />
          </Suspense>
        )}
      </main>

      {/* Mobile Connect QR Modal */}
      <MobileTerminalModal
        isOpen={isMobileModalOpen}
        onClose={() => setIsMobileModalOpen(false)}
        onSwitchToMobileMode={() => setIsHandheldMode(true)}
        orderId={modalOrderId}
        activePresetId={modalPresetId}
      />

      {/* Footer */}
      {!isHandheldMode && (
        <footer className="border-t border-slate-200 bg-white py-3.5 px-6 text-center text-xs text-slate-500 mt-auto">
          <div className="max-w-4xl mx-auto space-y-1">
            <p className="font-medium text-slate-600">
              Demo SKU catalog and 120 sample orders are simulated data. 3D packing, DIM pricing, and fleet optimization run live on any input or uploaded CSV.
            </p>
            <p className="text-[11px] text-slate-400">
              BoxFit 3D • 100% Deterministic TypeScript Core Engine • Compliant with EU PPWR (Regulation (EU) 2025/40)
            </p>
          </div>
        </footer>
      )}
    </div>
  );
}

export default App;
