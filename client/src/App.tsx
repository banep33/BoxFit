import React, { useState, useEffect, lazy, Suspense } from 'react';
import { FleetAuditPage } from './pages/FleetAuditPage.js';
import { MobileTerminalModal } from './components/MobileTerminalModal.js';
import { HandheldMobileView } from './components/HandheldMobileView.js';
import { resetDemoData, packOrderApi, fetchCatalog, fetchPresets } from './api/client.js';
import { OrderItemInput, PackResponse } from '@boxfit/shared';
import { Layers, BarChart3, Database, RotateCcw, QrCode } from 'lucide-react';
import { BrandMark } from './components/ui.js';

const PackStationPage = lazy(() => import('./pages/PackStationPage.js').then(m => ({ default: m.PackStationPage })));
const CatalogPage = lazy(() => import('./pages/CatalogPage.js').then(m => ({ default: m.CatalogPage })));

type TabId = 'pack' | 'audit' | 'catalog';

const NAV_TABS: { id: TabId; label: string; short: string; icon: React.ElementType }[] = [
  { id: 'audit', label: 'Fleet audit', short: 'Audit', icon: BarChart3 },
  { id: 'pack', label: 'Pack station', short: 'Pack', icon: Layers },
  { id: 'catalog', label: 'Catalog & tariffs', short: 'Catalog', icon: Database }
];

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>('audit');
  const [inspectOrderItems, setInspectOrderItems] = useState<OrderItemInput[] | undefined>();
  const [inspectCarrierId, setInspectCarrierId] = useState<string | undefined>();
  const [inspectOrderId, setInspectOrderId] = useState<string | undefined>();
  const [isResetting, setIsResetting] = useState<boolean>(false);

  // Mobile Handheld State
  const [isMobileModalOpen, setIsMobileModalOpen] = useState<boolean>(false);
  const [isHandheldMode, setIsHandheldMode] = useState<boolean>(false);
  const [handheldPackRes, setHandheldPackRes] = useState<PackResponse | null>(null);
  const [handheldOrderId, setHandheldOrderId] = useState<string>(() => {
    return new URLSearchParams(window.location.search).get('orderId') || 'ORD-2026-0042';
  });
  const [modalOrderId, setModalOrderId] = useState<string>('ORD-2026-0042');
  const [modalPresetId, setModalPresetId] = useState<string | null>('preset-wellness');

  // Auto-detect if opened directly on a mobile screen or via ?mobile query
  useEffect(() => {
    if (window.innerWidth < 768 || window.location.search.includes('mobile')) {
      setIsHandheldMode(true);
    }
    // Auto-redirect to HTTPS on LAN so live camera is allowed by mobile browsers
    if (
      window.location.protocol === 'http:' &&
      window.location.hostname !== 'localhost' &&
      window.location.hostname !== '127.0.0.1'
    ) {
      window.location.href = window.location.href.replace('http:', 'https:');
    }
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
      <div className="h-[100dvh] w-full bg-bay text-white flex flex-col overflow-hidden">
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
    <div className="min-h-screen flex flex-col text-ink">
      {/* Top bar */}
      <header className="sticky top-0 z-40 bg-white/85 backdrop-blur-md border-b border-line">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center gap-4">
          <a
            href="/"
            onClick={e => {
              e.preventDefault();
              setActiveTab('audit');
            }}
            className="flex items-center gap-2.5 shrink-0 rounded-ctl"
            aria-label="BoxFit 3D — Fleet audit"
          >
            <BrandMark />
            <span className="leading-none">
              <span className="block text-[17px] font-bold tracking-tight condensed">BoxFit 3D</span>
              <span className="hidden sm:block text-micro text-ink-3 mt-0.5">Cartonization & PPWR fleet optimizer</span>
            </span>
          </a>

          {/* Desktop tabs */}
          <nav className="hidden md:flex items-stretch h-14 ml-4 gap-1" aria-label="Main">
            {NAV_TABS.map(tab => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  data-testid={`nav-${tab.id}`}
                  aria-current={active ? 'page' : undefined}
                  className={`relative flex items-center gap-2 px-3 text-small font-semibold transition-colors cursor-pointer ${
                    active ? 'text-ink' : 'text-ink-3 hover:text-ink'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? 'text-cobalt-500' : ''}`} />
                  {tab.label}
                  <span
                    className={`absolute left-2 right-2 -bottom-px h-[2px] rounded-full bg-cobalt-500 transition-transform duration-200 origin-center ${
                      active ? 'scale-x-100' : 'scale-x-0'
                    }`}
                  />
                </button>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-2 shrink-0">
            <span className="hidden xl:inline-flex chip chip-cobalt" title="Regulation (EU) 2025/40 — Packaging and Packaging Waste">
              EU PPWR 2025/40
            </span>
            <button
              onClick={() => setIsMobileModalOpen(true)}
              data-testid="open-mobile-modal"
              className="btn btn-secondary btn-sm sm:h-9 sm:px-3.5 sm:text-small"
              title="Connect a phone or Zebra scanner terminal via QR code"
            >
              <QrCode className="w-4 h-4 text-cobalt-500" />
              <span>Mobile picker</span>
            </button>
            <button
              onClick={handleResetData}
              data-testid="reset-demo"
              aria-label="Reset demo data"
              disabled={isResetting}
              className="btn btn-ghost btn-sm sm:h-9"
              title="Reset catalog and orders to default demo state"
            >
              <RotateCcw className={`w-4 h-4 ${isResetting ? 'animate-spin' : ''}`} />
              <span className="hidden lg:inline">Reset demo</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-3 sm:px-6 pt-4 sm:pt-5 pb-24 md:pb-8">
        <div key={activeTab} className="animate-fade-in">
          {activeTab === 'audit' && <FleetAuditPage onInspectOrder={handleInspectIn3D} />}
          {activeTab === 'pack' && (
            <Suspense
              fallback={
                <div className="flex items-center justify-center h-96 text-ink-3 text-small font-medium">
                  Loading 3D Pack Station...
                </div>
              }
            >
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
            <Suspense
              fallback={
                <div className="flex items-center justify-center h-96 text-ink-3 text-small font-medium">
                  Loading Catalog...
                </div>
              }
            >
              <CatalogPage />
            </Suspense>
          )}
        </div>
      </main>

      {/* Mobile bottom tabs */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-line pb-safe"
        aria-label="Main"
      >
        <div className="grid grid-cols-3">
          {NAV_TABS.map(tab => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-0.5 pt-2 pb-1 text-micro font-semibold cursor-pointer ${
                  active ? 'text-cobalt-600' : 'text-ink-3'
                }`}
              >
                <span className={`flex items-center justify-center w-12 h-7 rounded-full transition-colors ${active ? 'bg-cobalt-50' : ''}`}>
                  <Icon className="w-[18px] h-[18px]" />
                </span>
                {tab.short}
              </button>
            );
          })}
        </div>
      </nav>

      <MobileTerminalModal
        isOpen={isMobileModalOpen}
        onClose={() => setIsMobileModalOpen(false)}
        onSwitchToMobileMode={() => setIsHandheldMode(true)}
        orderId={modalOrderId}
        activePresetId={modalPresetId}
      />

      <footer className="hidden md:block border-t border-line bg-white/60">
        <div className="max-w-[1440px] mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-caption text-ink-3">
          <p>
            Demo catalog and the 120 sample orders are simulated. Packing, DIM pricing and fleet optimization run live on any input or uploaded CSV.
          </p>
          <p className="text-ink-4">Deterministic TypeScript engine, runs fully local</p>
        </div>
      </footer>
    </div>
  );
}

export default App;
