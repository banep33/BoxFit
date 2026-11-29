import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { FleetAuditPage } from './pages/FleetAuditPage.js';
import { MobileTerminalModal } from './components/MobileTerminalModal.js';
import { resetDemoData, packOrderApi, fetchCatalog, fetchPresets } from './api/client.js';
import { OrderItemInput, PackResponse } from '@boxfit/shared';
import { Layers, BarChart3, Database, RotateCcw, QrCode, Command as CommandIcon, Moon, LogIn, LogOut } from 'lucide-react';
import { BrandMark } from './components/ui.js';
import { ThemeToggle } from './components/ThemeToggle.js';
import { CommandMenu, Command } from './components/CommandMenu.js';
import { useTheme } from './utils/theme.js';
import { useAuth } from './components/AuthGate.js';

// Heavy pages load on first visit instead of with the first screen.
const HandheldMobileView = lazy(() => import('./components/HandheldMobileView.js').then(m => ({ default: m.HandheldMobileView })));

const supportsViewTransitions = typeof document !== 'undefined' && 'startViewTransition' in document;

const PageSkeleton: React.FC = () => (
  <div className="space-y-4" role="status" aria-busy="true" aria-label="Loading page">
    <div className="skeleton h-24" />
    <div className="skeleton h-72" />
  </div>
);

const PackStationPage = lazy(() => import('./pages/PackStationPage.js').then(m => ({ default: m.PackStationPage })));
const CatalogPage = lazy(() => import('./pages/CatalogPage.js').then(m => ({ default: m.CatalogPage })));

type TabId = 'pack' | 'audit' | 'catalog';

const NAV_TABS: { id: TabId; label: string; short: string; icon: React.ElementType }[] = [
  { id: 'audit', label: 'Fleet audit', short: 'Audit', icon: BarChart3 },
  { id: 'pack', label: 'Pack station', short: 'Pack', icon: Layers },
  { id: 'catalog', label: 'Catalog & tariffs', short: 'Catalog', icon: Database }
];

export function App() {
  const [activeTab, setActiveTabState] = useState<TabId>('audit');
  const [isCommandMenuOpen, setIsCommandMenuOpen] = useState<boolean>(false);
  const { toggleTheme } = useTheme();
  const { user, anonymous, signOut, requestSignIn } = useAuth();

  // Crossfade between tabs with the View Transitions API when the browser and user allow it.
  const setActiveTab = useCallback((tab: TabId) => {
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandMenuOpen(open => !open);
        return;
      }
      if (e.altKey && ['1', '2', '3'].includes(e.key)) {
        e.preventDefault();
        setActiveTab(NAV_TABS[Number(e.key) - 1].id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setActiveTab]);

  const commands = useMemo<Command[]>(
    () => [
      ...NAV_TABS.map((tab, index) => {
        const Icon = tab.icon;
        return { id: `go-${tab.id}`, label: `Go to ${tab.label}`, hint: `Alt+${index + 1}`, icon: <Icon className="w-4 h-4" />, run: () => setActiveTab(tab.id) };
      }),
      { id: 'mobile', label: 'Open mobile picker', icon: <QrCode className="w-4 h-4" />, run: () => setIsMobileModalOpen(true) },
      { id: 'theme', label: 'Toggle light or dark theme', icon: <Moon className="w-4 h-4" />, run: toggleTheme }
    ],
    [setActiveTab, toggleTheme]
  );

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
            <span className="hidden xl:inline-flex chip chip-cobalt" title="Regulation (EU) 2025/40 — Packaging and Packaging Waste">
              EU PPWR 2025/40
            </span>
            <button
              onClick={() => setIsCommandMenuOpen(true)}
              data-testid="open-command-menu"
              className="hidden lg:inline-flex btn btn-ghost btn-sm sm:h-9 text-ink-3"
              aria-label="Command menu, Ctrl K"
              title="Command menu (Ctrl+K)"
            >
              <CommandIcon className="w-4 h-4" />
              <kbd className="chip chip-neutral">Ctrl K</kbd>
            </button>
            <button
              onClick={() => setIsMobileModalOpen(true)}
              data-testid="open-mobile-modal"
              className="btn btn-secondary btn-sm sm:h-9 sm:px-3.5 sm:text-small"
              title="Connect a phone or Zebra scanner terminal via QR code"
            >
              <QrCode className="w-4 h-4 text-cobalt-500" />
              <span>Mobile picker</span>
            </button>
            <span className="hidden md:inline-flex chip" data-testid="current-user" title={anonymous ? 'Development mode without sign-in' : user?.email}>
              {anonymous ? 'Dev mode' : `${user?.email.split('@')[0]} · ${user?.role}`}
            </span>
            <button
              onClick={anonymous ? requestSignIn : () => void signOut()}
              data-testid={anonymous ? 'sign-in' : 'sign-out'}
              aria-label={anonymous ? 'Sign in' : 'Sign out'}
              className="btn btn-ghost btn-sm sm:h-9"
              title={anonymous ? 'Sign in' : 'Sign out'}
            >
              {anonymous ? <LogIn className="w-4 h-4" /> : <LogOut className="w-4 h-4" />}
            </button>
            {(anonymous || user?.role === 'admin') && (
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
            )}
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Main */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-3 sm:px-6 pt-4 sm:pt-5 pb-24 md:pb-8">
        <div key={activeTab} className={supportsViewTransitions ? undefined : 'animate-fade-in'}>
          {activeTab === 'audit' && <FleetAuditPage onInspectOrder={handleInspectIn3D} />}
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
                onOpenMobileModal={(orderId, presetId) => {
                  if (orderId) setModalOrderId(orderId);
                  if (presetId !== undefined) setModalPresetId(presetId);
                  setIsMobileModalOpen(true);
                }}
              />
            )}
            {activeTab === 'catalog' && <CatalogPage />}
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

      <CommandMenu open={isCommandMenuOpen} onClose={() => setIsCommandMenuOpen(false)} commands={commands} />

      <MobileTerminalModal
        isOpen={isMobileModalOpen}
        onClose={() => setIsMobileModalOpen(false)}
        onSwitchToMobileMode={() => setIsHandheldMode(true)}
        orderId={modalOrderId}
        activePresetId={modalPresetId}
      />

      <footer className="hidden md:block border-t border-line bg-surface/60">
        <div className="max-w-[1440px] mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-caption text-ink-3">
          <p>
            Demo catalog and the 120 sample orders are simulated. Packing, DIM pricing and fleet optimization run live on any input or uploaded CSV.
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
