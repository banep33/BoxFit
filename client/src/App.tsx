import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { FleetAuditPage } from './pages/FleetAuditPage.js';
import { resetDemoData, packOrderApi, fetchCatalog, fetchPresets, getDataVersion } from './api/client.js';
import { OrderItemInput, PackResponse } from '@boxfit/shared';
import { Layers, BarChart3, Database, RotateCcw } from 'lucide-react';
import { BrandMark } from './components/ui.js';
import { ThemeToggle } from './components/ThemeToggle.js';

// Heavy pages load on first visit instead of with the first screen.
const HandheldMobileView = lazy(() => import('./components/HandheldMobileView.js').then(m => ({ default: m.HandheldMobileView })));

const supportsViewTransitions = typeof document !== 'undefined' && 'startViewTransition' in document;

const PageSkeleton: React.FC = () => (
  <div className="space-y-4" role="status" aria-busy="true" aria-label="Loading page">
    <div className="skeleton h-24" />
    <div className="skeleton h-72" />
  </div>
);

const loadPackStation = () => import('./pages/PackStationPage.js');
const loadCatalog = () => import('./pages/CatalogPage.js');
const PackStationPage = lazy(() => loadPackStation().then(m => ({ default: m.PackStationPage })));
const CatalogPage = lazy(() => loadCatalog().then(m => ({ default: m.CatalogPage })));

type TabId = 'pack' | 'audit' | 'catalog';

const NAV_TABS: { id: TabId; label: string; short: string; icon: React.ElementType }[] = [
  { id: 'audit', label: 'Fleet audit', short: 'Audit', icon: BarChart3 },
  { id: 'pack', label: 'Pack station', short: 'Pack', icon: Layers },
  { id: 'catalog', label: 'Catalog & tariffs', short: 'Catalog', icon: Database }
];

export function App() {
  const [activeTab, setActiveTabState] = useState<TabId>('audit');
  // Audit and catalog stay mounted once opened, so switching back is instant instead of re-fetching and re-auditing.
  const [openedTabs, setOpenedTabs] = useState<ReadonlySet<TabId>>(() => new Set<TabId>(['audit']));
  const [reloadKeys, setReloadKeys] = useState<Record<TabId, number>>({ audit: 0, pack: 0, catalog: 0 });
  const activeTabRef = useRef<TabId>('audit');
  const versionWhenLeft = useRef<Record<TabId, number>>({ audit: 0, pack: 0, catalog: 0 });

  // Fetch the other tabs' code while the browser is idle so the first switch does not wait on the network.
  useEffect(() => {
    const preload = () => {
      void loadCatalog();
      void loadPackStation();
    };
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
    if (idle) idle(preload);
    else setTimeout(preload, 800);
  }, []);

  // Crossfade between tabs with the View Transitions API when the browser and user allow it.
  const setActiveTab = useCallback((tab: TabId) => {
    const previous = activeTabRef.current;
    if (tab === previous) return;
    versionWhenLeft.current[previous] = getDataVersion();
    activeTabRef.current = tab;
    // Something changed elsewhere while this tab was in the background: rebuild it so it shows current data.
    if (tab !== 'pack' && versionWhenLeft.current[tab] !== getDataVersion()) {
      setReloadKeys(keys => ({ ...keys, [tab]: keys[tab] + 1 }));
    }
    setOpenedTabs(opened => (opened.has(tab) ? opened : new Set(opened).add(tab)));
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (supportsViewTransitions && !reduceMotion) {
      (document as Document & { startViewTransition: (update: () => void) => unknown }).startViewTransition(() =>
        flushSync(() => setActiveTabState(tab))
      );
    } else {
      setActiveTabState(tab);
    }
  }, []);
  const [inspectOrderItems, setInspectOrderItems] = useState<OrderItemInput[] | undefined>();
  const [inspectCarrierId, setInspectCarrierId] = useState<string | undefined>();
  const [inspectOrderId, setInspectOrderId] = useState<string | undefined>();
  const [isResetting, setIsResetting] = useState<boolean>(false);

  // Mobile Handheld State
  const [isHandheldMode, setIsHandheldMode] = useState<boolean>(false);
  const [handheldPackRes, setHandheldPackRes] = useState<PackResponse | null>(null);
  const [handheldOrderId, setHandheldOrderId] = useState<string>(() => {
    return new URLSearchParams(window.location.search).get('orderId') || 'ORD-2026-0042';
  });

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
    if (!confirm('Reset all demo data to the default catalog, cartons and sample orders?')) return;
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && ['1', '2', '3'].includes(e.key)) {
        e.preventDefault();
        setActiveTab(NAV_TABS[Number(e.key) - 1].id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setActiveTab]);


  if (isHandheldMode) {
    return (
      <div className="h-[100dvh] w-full bg-bay text-white flex flex-col overflow-hidden">
        <Suspense fallback={<div className="flex-1 skeleton !rounded-none !bg-bay-2" role="status" aria-busy="true" aria-label="Loading scanner" />}>
          <HandheldMobileView
            packResponse={handheldPackRes}
            orderId={handheldOrderId}
            onScanNextOrder={handleScanNextHandheldOrder}
            onExitMobileMode={() => setIsHandheldMode(false)}
          />
        </Suspense>
      </div>
    );
  }

  return (
    <div className="min-h-dvh flex flex-col text-ink">
      {/* Top bar */}
      <header className="sticky top-0 z-40 bg-surface/85 backdrop-blur-md border-b border-line pt-[env(safe-area-inset-top)]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center gap-4">
          <a
            href="/"
            onClick={e => {
              e.preventDefault();
              setActiveTab('audit');
            }}
            className="flex items-center gap-2.5 shrink-0 rounded-ctl"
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
                  title={`${tab.label} (Alt+${NAV_TABS.indexOf(tab) + 1})`}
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
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Main */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-3 sm:px-6 pt-4 sm:pt-5 pb-24 md:pb-8">
        <div>
          <div hidden={activeTab !== 'audit'}>
            <FleetAuditPage key={reloadKeys.audit} onInspectOrder={handleInspectIn3D} />
          </div>
          <Suspense fallback={<PageSkeleton />}>
            {activeTab === 'pack' && (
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
              />
            )}
            {openedTabs.has('catalog') && (
              <div hidden={activeTab !== 'catalog'} data-testid="catalog-page">
                <CatalogPage key={reloadKeys.catalog} />
              </div>
            )}
          </Suspense>
        </div>
      </main>

      {/* Mobile bottom tabs */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-surface/95 backdrop-blur-md border-t border-line pb-safe"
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
                  active ? 'text-cobalt-700' : 'text-ink-3'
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

      <footer className="hidden md:block border-t border-line bg-surface/60">
        <div className="max-w-[1440px] mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-caption text-ink-3">
          <p>
            Sample orders and product sizes come from the public Olist e-commerce dataset (300 real orders). Packing, DIM pricing and fleet optimization run live on any input or uploaded CSV.
          </p>
          <p className="text-ink-3">
            Deterministic TypeScript engine, runs fully local.{' '}
            <a href="/privacy.html" className="underline underline-offset-2 hover:text-ink">Privacy</a>
          </p>
        </div>
      </footer>
    </div>
  );
}

export default App;
