import React, { useState, useEffect, useRef } from 'react';
import {
  BoxType,
  CarrierTariff,
  DemoPreset,
  OrderItemInput,
  PackResponse,
  PlacedItem,
  Product
} from '@boxfit/shared';
import { fetchCatalog, fetchPresets, packOrderApi, logIdealBox, logPpwrException, logShipment } from '../api/client.js';
import { findLoggedException, logException, orderSignature } from '../utils/ppwrExceptions.js';
import { PackKpiBar } from '../components/PackKpiBar.js';
import { ComparisonCard } from '../components/ComparisonCard.js';
import { BoxViewer3D } from '../components/LazyBoxViewer3D.js';
import { StepControls } from '../components/StepControls.js';
import { ItemBadge } from '../components/ItemBadge.js';
import { playScannerBeep } from '../utils/beep.js';
import { Dim, EmptyState, Swatch, VoidGauge } from '../components/ui.js';
import {
  Package,
  Plus,
  Minus,
  Trash2,
  Sparkles,
  Search,
  Truck,
  RotateCcw,
  Check,
  ChevronRight,
  Layers,
  Info,
  ShieldAlert,
  Barcode,
  Smartphone,
  CheckCircle2,
  QrCode,
  FileText
} from 'lucide-react';

interface PackStationPageProps {
  initialOrderItems?: OrderItemInput[];
  initialCarrierId?: string;
  initialOrderId?: string;
  onClearInitialOrder?: () => void;
  onBackToAudit?: () => void;
  onOpenMobileModal?: (orderId?: string, presetId?: string | null) => void;
}

export const PackStationPage: React.FC<PackStationPageProps> = ({
  initialOrderItems,
  initialCarrierId,
  initialOrderId,
  onClearInitialOrder,
  onBackToAudit,
  onOpenMobileModal
}) => {
  const [products, setProducts] = useState<Product[]>([]);
  const [boxes, setBoxes] = useState<BoxType[]>([]);
  const [carriers, setCarriers] = useState<CarrierTariff[]>([]);
  const [presets, setPresets] = useState<DemoPreset[]>([]);

  const [selectedCarrierId, setSelectedCarrierId] = useState<string>('eu-express');
  const [orderItems, setOrderItems] = useState<OrderItemInput[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activePresetId, setActivePresetId] = useState<string | null>('preset-wellness');
  const [leftTab, setLeftTab] = useState<'cart' | 'catalog'>('cart');

  // Scanner Simulator State
  const [scannedOrderId, setScannedOrderId] = useState<string>(initialOrderId || 'ORD-2026-0042');
  const [inspectedFromAuditId, setInspectedFromAuditId] = useState<string | null>(initialOrderId || null);
  const [scanFlash, setScanFlash] = useState<boolean>(false);

  const [packResponse, setPackResponse] = useState<PackResponse | null>(null);
  const [selectedBoxIndex, setSelectedBoxIndex] = useState<number>(0);
  const [visibleStep, setVisibleStep] = useState<number>(1);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isExploded, setIsExploded] = useState<boolean>(false);
  const [isWireframe, setIsWireframe] = useState<boolean>(false);
  const [hoveredItemId, setHoveredItemId] = useState<string | null>(null);
  const [cameraResetKey, setCameraResetKey] = useState<number>(0);

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isPacking, setIsPacking] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [ppwrExceptionLogged, setPpwrExceptionLogged] = useState<string | null>(null);
  const [isPreviewingTailoredBox, setIsPreviewingTailoredBox] = useState<boolean>(false);
  const [procurementSentMessage, setProcurementSentMessage] = useState<string | null>(null);

  const animTimerRef = useRef<number | null>(null);
  const packAbortRef = useRef<AbortController | null>(null);

  // Load initial catalog & presets
  useEffect(() => {
    async function loadData() {
      try {
        setIsLoading(true);
        const [catData, presetsData] = await Promise.all([
          fetchCatalog(),
          fetchPresets()
        ]);
        setProducts(catData.products);
        setBoxes(catData.boxes);
        setCarriers(catData.carriers);
        setPresets(presetsData);

        if (catData.carriers.length > 0) {
          setSelectedCarrierId(initialCarrierId || catData.carriers[0].id);
        }

        if (initialOrderItems && initialOrderItems.length > 0) {
          setOrderItems(initialOrderItems);
          setActivePresetId(null);
          if (initialOrderId) {
            setScannedOrderId(initialOrderId);
            setInspectedFromAuditId(initialOrderId);
          }
          triggerPack(initialOrderItems, initialCarrierId || catData.carriers[0].id, catData.carriers);
          if (onClearInitialOrder) onClearInitialOrder();
        } else if (presetsData.length > 0) {
          const p1 = presetsData[0];
          setOrderItems(p1.items);
          setSelectedCarrierId(p1.carrierId);
          setActivePresetId(p1.id);
          triggerPack(p1.items, p1.carrierId, catData.carriers);
        }
      } catch (err: any) {
        setError(err.message || 'Failed to initialize Pack Station');
      } finally {
        setIsLoading(false);
      }
    }
    loadData();
  }, []);

  // Handle animation timer
  useEffect(() => {
    if (isPlaying) {
      animTimerRef.current = window.setInterval(() => {
        setVisibleStep(prev => {
          const totalSteps = currentBox?.items.length || 1;
          if (prev >= totalSteps) {
            setIsPlaying(false);
            return prev;
          }
          return prev + 1;
        });
      }, 750);
    } else if (animTimerRef.current) {
      clearInterval(animTimerRef.current);
      animTimerRef.current = null;
    }
    return () => {
      if (animTimerRef.current) clearInterval(animTimerRef.current);
    };
  }, [isPlaying, packResponse, selectedBoxIndex]);

  const triggerPack = async (
    items: OrderItemInput[],
    carrierId: string,
    availableCarriers: CarrierTariff[] = carriers
  ) => {
    if (items.length === 0) {
      setPackResponse(null);
      setPpwrExceptionLogged(null);
      return;
    }
    // Only the newest request may update the screen; rapid clicks must not let a slower, older reply win.
    packAbortRef.current?.abort();
    const controller = new AbortController();
    packAbortRef.current = controller;

    try {
      setIsPacking(true);
      setError(null);
      setPpwrExceptionLogged(null);
      setIsPreviewingTailoredBox(false);
      setProcurementSentMessage(null);
      const res = await packOrderApi({ items, carrierId }, controller.signal);
      setPackResponse(res);
      setPpwrExceptionLogged(findLoggedException(orderSignature(items, carrierId)));
      setSelectedBoxIndex(0);
      const totalSteps = res.optimized.boxes[0]?.items.length || 1;
      setVisibleStep(totalSteps);
      setIsPlaying(false);
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
      setError(err instanceof Error ? err.message : 'Error packing order');
    } finally {
      if (packAbortRef.current === controller) setIsPacking(false);
    }
  };

  const handlePresetClick = (preset: DemoPreset) => {
    setActivePresetId(preset.id);
    setSelectedCarrierId(preset.carrierId);
    setOrderItems(preset.items);
    triggerPack(preset.items, preset.carrierId);
  };

  const handleSimulateScan = () => {
    playScannerBeep();
    setScanFlash(true);
    setTimeout(() => setScanFlash(false), 250);

    // Pick random preset or next scenario
    if (presets.length > 0) {
      const randomPreset = presets[Math.floor(Math.random() * presets.length)];
      setActivePresetId(randomPreset.id);
      setSelectedCarrierId(randomPreset.carrierId);
      setOrderItems(randomPreset.items);
      const nextNum = Math.floor(1000 + Math.random() * 9000);
      setScannedOrderId(`ORD-2026-${nextNum}`);
      triggerPack(randomPreset.items, randomPreset.carrierId);
    }
  };

  const handleQuantityChange = (productId: string, delta: number) => {
    setActivePresetId(null);
    const existing = orderItems.find(i => i.productId === productId);
    let updated: OrderItemInput[];
    if (!existing && delta > 0) {
      updated = [...orderItems, { productId, quantity: delta }];
    } else if (existing) {
      const newQty = existing.quantity + delta;
      if (newQty <= 0) {
        updated = orderItems.filter(i => i.productId !== productId);
      } else {
        updated = orderItems.map(i => (i.productId === productId ? { ...i, quantity: newQty } : i));
      }
    } else {
      updated = orderItems;
    }
    setOrderItems(updated);
    triggerPack(updated, selectedCarrierId);
  };

  const handleClearOrder = () => {
    setActivePresetId(null);
    setOrderItems([]);
    setPackResponse(null);
  };

  const handleCarrierChange = (newCarrierId: string) => {
    setSelectedCarrierId(newCarrierId);
    if (orderItems.length > 0) {
      triggerPack(orderItems, newCarrierId);
    }
  };

  const handleSendRescueRequest = async () => {
    if (!packResponse?.ppwrRescueCandidate || !packResponse.optimized.boxes[0]) return;
    const rescue = packResponse.ppwrRescueCandidate;
    const box = packResponse.optimized.boxes[0];
    playScannerBeep();

    try {
      await logIdealBox({
        orderId: scannedOrderId || 'ORD-2026-9041',
        usedBoxCode: box.box.code,
        voidSpacePct: box.emptySpacePct,
        idealLengthCm: rescue.suggestedBox.lengthCm,
        idealWidthCm: rescue.suggestedBox.widthCm,
        idealHeightCm: rescue.suggestedBox.heightCm,
        potentialSavingsEur: rescue.projectedSavingsEur
      });
      setProcurementSentMessage(
        `Request for a new carton (${rescue.suggestedBox.lengthCm}×${rescue.suggestedBox.widthCm}×${rescue.suggestedBox.heightCm} cm) sent to procurement and logged in the Fleet Audit report. The physical parcel is packed in ${box.box.code}.`
      );
      setIsPreviewingTailoredBox(true);
    } catch (err: any) {
      console.warn('Procurement logging error:', err);
    }
  };

  const [registeredSignature, setRegisteredSignature] = useState<string | null>(null);

  const registerShipment = async (status: 'PASS' | 'EXEMPT_ART24', exceptionId?: string) => {
    if (!packResponse) return;
    const signature = orderSignature(orderItems, selectedCarrierId);
    const worst = Math.max(...packResponse.optimized.boxes.map(b => b.emptySpacePct));
    setRegisteredSignature(signature);
    await logShipment({
      orderId: scannedOrderId || 'ORD-2026-9041',
      boxCodes: packResponse.optimized.boxes.map(b => b.box.code),
      totalCostEur: packResponse.optimized.totalCostEur,
      voidSpacePct: worst,
      ppwrStatus: status,
      exceptionId,
      reason: exceptionId ? 'Article 24.3(b) - Technical impossibility / fragile protection' : undefined,
      carrierId: selectedCarrierId,
      source: 'desktop',
      cardboardSavedKg: packResponse.savings.cardboardSavedKg
    });
  };

  const handleLogException = async () => {
    const excId = logException(orderSignature(orderItems, selectedCarrierId));
    setPpwrExceptionLogged(excId);
    playScannerBeep();

    if (packResponse && packResponse.optimized.boxes[0]) {
      const box = packResponse.optimized.boxes[0];
      const rescue = packResponse.ppwrRescueCandidate;
      const idealL = rescue?.suggestedBox.lengthCm || box.box.lengthCm;
      const idealW = rescue?.suggestedBox.widthCm || box.box.widthCm;
      const idealH = rescue?.suggestedBox.heightCm || box.box.heightCm;
      const savings = rescue?.projectedSavingsEur || 3.5;

      try {
        await Promise.all([
          logPpwrException({
            id: excId,
            orderId: scannedOrderId || 'ORD-2026-9041',
            boxCode: box.box.code,
            voidSpacePct: box.emptySpacePct,
            reason: 'Article 24.3(b) - Technical impossibility / fragile protection',
            carrierId: selectedCarrierId
          }),
          logIdealBox({
            orderId: scannedOrderId || 'ORD-2026-9041',
            usedBoxCode: box.box.code,
            voidSpacePct: box.emptySpacePct,
            idealLengthCm: idealL,
            idealWidthCm: idealW,
            idealHeightCm: idealH,
            potentialSavingsEur: savings
          })
        ]);
      } catch (err) {
        console.warn('PPWR exception/procurement logging error:', err);
      }
      await registerShipment('EXEMPT_ART24', excId);
    }
  };

  const rescueCandidate = packResponse?.ppwrRescueCandidate;
  const currentBox = packResponse?.optimized.boxes[selectedBoxIndex];
  const displayBox =
    isPreviewingTailoredBox && packResponse?.ppwrRescueCandidate
      ? packResponse.ppwrRescueCandidate.suggestedBox
      : currentBox?.box;
  const totalStepsInCurrentBox = currentBox?.items.length || 1;

  const filteredProducts = products.filter(
    p =>
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.sku.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.category.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const cartUnits = orderItems.reduce((acc, it) => acc + it.quantity, 0);
  const cartIds = new Set(orderItems.map(i => i.productId));

  return (
    <div className="space-y-4">
      {/* ── Station bar: scan an order, or load a scenario ── */}
      <section
        className={`panel relative overflow-hidden transition-[border-color,box-shadow] duration-200 ${
          scanFlash ? 'border-ok-500 shadow-[0_0_0_3px_rgba(15,157,107,0.22)]' : ''
        }`}
      >
        {scanFlash && (
          <span
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-ok-500/15 to-transparent animate-scan-sweep"
            aria-hidden="true"
          />
        )}
        <div className="flex flex-col xl:flex-row xl:items-center gap-3 p-3 sm:p-3.5">
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <label className="relative basis-full sm:basis-auto">
              <span className="sr-only">Order barcode</span>
              <Barcode className="w-4 h-4 text-ink-3 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={scannedOrderId}
                onChange={e => setScannedOrderId(e.target.value)}
                className="input h-10 pl-9 w-full sm:w-44 font-semibold tracking-wide condensed text-body"
                title="Barcode order ID"
              />
            </label>
            <button
              onClick={handleSimulateScan}
              data-testid="scan-order"
              className="btn btn-primary h-10 flex-1 sm:flex-none"
              title="Simulate a barcode scan and pack the order live"
            >
              <Barcode className="w-4 h-4" />
              Scan order
            </button>
            {onOpenMobileModal && (
              <button
                onClick={() => onOpenMobileModal(scannedOrderId, activePresetId)}
                className="btn btn-secondary h-10 flex-1 sm:flex-none"
                title="Show this packing slip's QR code to scan with a phone"
              >
                <QrCode className="w-4 h-4 text-cobalt-500" />
                QR packing slip
              </button>
            )}
          </div>

          <div className="hidden xl:block w-px h-7 bg-line mx-1" aria-hidden="true" />

          <div className="flex items-center gap-2 min-w-0">
            {inspectedFromAuditId && onBackToAudit && (
              <button
                onClick={onBackToAudit}
                className="btn btn-sm bg-warn-50 text-warn-700 border border-warn-200 hover:bg-warn-100 shrink-0"
                title="Return to Batch Fleet Audit"
              >
                ← Fleet Audit ({inspectedFromAuditId})
              </button>
            )}
            <span className="text-caption text-ink-3 shrink-0">Scenario</span>
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar fade-x -mx-1 px-1 pr-8">
              {isLoading && presets.length === 0
                ? [0, 1, 2, 3].map(i => <span key={i} className="skeleton h-8 w-28 shrink-0" />)
                : presets.map(preset => {
                    const isSelected = activePresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        onClick={() => handlePresetClick(preset)}
                        data-testid={`preset-${preset.id}`}
                        aria-pressed={isSelected}
                        title={preset.description}
                        className={`shrink-0 inline-flex items-center gap-1.5 h-8 pl-3 pr-1.5 rounded-full border text-caption font-semibold transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-inverse text-white border-inverse'
                            : 'bg-surface text-ink-2 border-line-strong hover:border-ink-4 hover:text-ink'
                        }`}
                      >
                        {preset.name}
                        <span
                          className={`px-1.5 h-5 inline-flex items-center rounded-full text-micro font-bold ${
                            isSelected ? 'bg-white/15 text-white' : 'bg-paper-2 text-ink-3'
                          }`}
                        >
                          {preset.badge}
                        </span>
                      </button>
                    );
                  })}
            </div>
          </div>
        </div>
      </section>

      {error && (
        <div className="alert alert-bad" role="alert">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold">Packing didn't complete</p>
            <p className="text-caption opacity-90">{error}. Check that the API server is running on port 3001, then try again.</p>
          </div>
          {orderItems.length > 0 && (
            <button onClick={() => triggerPack(orderItems, selectedCarrierId)} className="btn btn-secondary btn-sm shrink-0">
              <RotateCcw className="w-3.5 h-3.5" /> Retry
            </button>
          )}
        </div>
      )}

      {/* ── Work area ── */}
      <div className="grid grid-cols-1 lg:grid-cols-[280px_minmax(0,1fr)] xl:grid-cols-[292px_minmax(0,1fr)_340px] gap-4 items-start">
        {/* Left: order builder */}
        <aside className="order-2 lg:order-1 panel overflow-hidden lg:sticky lg:top-[72px]">
          <div className="p-2 border-b border-line">
            <div className="seg w-full">
              <button onClick={() => setLeftTab('cart')} data-active={leftTab === 'cart'} className="seg-item flex-1">
                <Package className="w-3.5 h-3.5" />
                Order
                <span className="tabular-nums text-ink-4">{cartUnits}</span>
              </button>
              <button onClick={() => setLeftTab('catalog')} data-testid="tab-add-sku" data-active={leftTab === 'catalog'} className="seg-item flex-1">
                <Plus className="w-3.5 h-3.5" />
                Add SKU
                <span className="tabular-nums text-ink-4">{products.length}</span>
              </button>
            </div>
          </div>

          {leftTab === 'cart' && (
            <div className="p-3 space-y-3">
              <div>
                <label className="field-label flex items-center gap-1.5" htmlFor="carrier-select">
                  <Truck className="w-3.5 h-3.5 text-ink-3" /> Carrier tariff
                </label>
                <select
                  id="carrier-select"
                  value={selectedCarrierId}
                  onChange={e => handleCarrierChange(e.target.value)}
                  className="select"
                >
                  {carriers.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5 max-h-[320px] overflow-y-auto scroll-thin -mr-1 pr-1">
                {isLoading ? (
                  [0, 1, 2].map(i => <div key={i} className="skeleton h-[52px]" />)
                ) : orderItems.length === 0 ? (
                  <EmptyState
                    icon={<Package className="w-5 h-5" />}
                    title="No items in this order"
                    hint="Pick a scenario above, or add SKUs from the catalog."
                    action={
                      <button onClick={() => setLeftTab('catalog')} className="btn btn-secondary btn-sm">
                        <Plus className="w-3.5 h-3.5" /> Add SKU
                      </button>
                    }
                    className="py-6"
                  />
                ) : (
                  orderItems.map(item => {
                    const prod = products.find(p => p.id === item.productId);
                    if (!prod) return null;
                    return (
                      <div
                        key={item.productId}
                        className="flex items-center gap-2 p-2 pl-2.5 rounded-ctl border border-line hover:border-line-strong transition-colors"
                      >
                        <Swatch color={prod.color} />
                        <div className="min-w-0 flex-1">
                          <div className="text-small font-medium text-ink truncate">{prod.name}</div>
                          <div className="text-micro text-ink-3">
                            <Dim l={prod.lengthCm} w={prod.widthCm} h={prod.heightCm} /> · {prod.weightKg} kg
                          </div>
                        </div>
                        <div className="flex items-center rounded-ctl border border-line-strong shrink-0">
                          <button
                            onClick={() => handleQuantityChange(prod.id, -1)}
                            data-testid={`qty-dec-${prod.id}`}
                            className="w-7 h-7 flex items-center justify-center text-ink-3 hover:text-ink hover:bg-paper rounded-l-[8px] cursor-pointer"
                            aria-label={`Remove one ${prod.name}`}
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-6 text-center text-small font-semibold tabular-nums">{item.quantity}</span>
                          <button
                            onClick={() => handleQuantityChange(prod.id, 1)}
                            data-testid={`qty-inc-${prod.id}`}
                            className="w-7 h-7 flex items-center justify-center text-ink-3 hover:text-ink hover:bg-paper rounded-r-[8px] cursor-pointer"
                            aria-label={`Add one ${prod.name}`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="pt-3 border-t border-line flex items-center gap-2">
                <button
                  onClick={() => triggerPack(orderItems, selectedCarrierId)}
                  data-testid="recalculate"
                  disabled={orderItems.length === 0 || isPacking}
                  className="btn btn-primary flex-1"
                >
                  <Sparkles className={`w-4 h-4 ${isPacking ? 'animate-pulse' : ''}`} />
                  {isPacking ? 'Packing…' : 'Recalculate 3D'}
                </button>
                {orderItems.length > 0 && (
                  <button onClick={handleClearOrder} data-testid="clear-cart" className="btn btn-danger-ghost px-2.5" title="Clear all items" aria-label="Clear all items">
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          )}

          {leftTab === 'catalog' && (
            <div className="p-3 space-y-2.5">
              <label className="relative block">
                <span className="sr-only">Search SKUs</span>
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-4" />
                <input
                  type="search"
                  placeholder="Search name, SKU or category"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="input pl-9"
                />
              </label>

              <div className="space-y-1 max-h-[380px] overflow-y-auto scroll-thin -mr-1 pr-1">
                {filteredProducts.length === 0 ? (
                  <EmptyState
                    icon={<Search className="w-5 h-5" />}
                    title="No SKU matches"
                    hint={`Nothing found for “${searchQuery}”. Try a shorter term.`}
                    className="py-6"
                  />
                ) : (
                  filteredProducts.map(prod => {
                    const inCart = cartIds.has(prod.id);
                    return (
                      <div
                        key={prod.id}
                        className="group flex items-center gap-2 p-2 pl-2.5 rounded-ctl hover:bg-paper/70 transition-colors"
                      >
                        <Swatch color={prod.color} />
                        <div className="min-w-0 flex-1">
                          <div className="text-small font-medium text-ink truncate">{prod.name}</div>
                          <div className="text-micro text-ink-3 truncate">
                            {prod.sku} · <Dim l={prod.lengthCm} w={prod.widthCm} h={prod.heightCm} />
                          </div>
                        </div>
                        <button
                          onClick={() => handleQuantityChange(prod.id, 1)}
                          className="btn btn-secondary btn-sm shrink-0"
                          aria-label={`Add ${prod.name}`}
                        >
                          {inCart ? <Check className="w-3.5 h-3.5 text-ok-700" /> : <Plus className="w-3.5 h-3.5" />}
                          Add
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </aside>

        {/* Center: readout + 3D bay */}
        <div className="order-1 lg:order-2 space-y-4 min-w-0">
          {packResponse ? (
            <PackKpiBar
              packResponse={packResponse}
              isExceptionLogged={!!ppwrExceptionLogged}
              exceptionId={ppwrExceptionLogged}
            />
          ) : isLoading ? (
            <div className="skeleton h-[104px] rounded-panel" />
          ) : null}

          {/* PPWR rescue: no carton in the fleet meets the 50% limit */}
          {packResponse && packResponse.optimized.boxes.length > 0 && !packResponse.optimized.ppwrCompliant && (
            <section className="panel overflow-hidden border-bad-100 animate-rise-in">
              <div className="flex items-start gap-3 p-4 bg-bad-50/60 border-b border-bad-100">
                <span className="w-8 h-8 rounded-ctl bg-surface border border-bad-100 text-bad-700 flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-small font-semibold text-bad-700 flex flex-wrap items-center gap-2">
                    EU PPWR: empty space over the limit
                    <span className="chip bg-surface text-bad-700 ring-1 ring-inset ring-bad-100 tabular-nums">
                      {packResponse.optimized.avgEmptySpacePct}% &gt; 50%
                    </span>
                  </h3>
                  <p className="text-caption text-ink-2 mt-0.5">
                    No standard carton in the fleet meets the limit. Choose an operating procedure:
                  </p>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-px bg-line">
                <div className="bg-surface p-4 space-y-2">
                  <div className="text-caption text-ink-3">Smallest existing carton on the shelf</div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="box-tag text-caption h-6">{packResponse.optimized.boxes[0].box.code}</span>
                    <Dim
                      className="text-caption text-ink-2"
                      l={packResponse.optimized.boxes[0].box.lengthCm}
                      w={packResponse.optimized.boxes[0].box.widthCm}
                      h={packResponse.optimized.boxes[0].box.heightCm}
                    />
                  </div>
                  <VoidGauge pct={packResponse.optimized.avgEmptySpacePct} size="sm" />
                  <div className="text-caption font-medium text-bad-700">
                    {packResponse.optimized.avgEmptySpacePct}% empty (BOX-XS to M are too small)
                  </div>
                  <button
                    onClick={handleLogException}
                    data-testid="ppwr-exception"
                    className="btn btn-warn w-full mt-1"
                    title="Pack into the smallest available carton and log a legal exception under Article 24 of EU PPWR for customs"
                  >
                    <FileText className="w-4 h-4" />
                    Pack in {packResponse.optimized.boxes[0].box.code} + Art. 24 exception
                  </button>
                </div>

                {rescueCandidate ? (
                <div className="bg-surface p-4 space-y-2">
                  <div className="text-caption text-cobalt-700 font-medium">Custom size (box-on-demand)</div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="chip chip-cobalt h-6 text-caption">Tailored carton</span>
                    <Dim
                      className="text-caption text-ink-2"
                      l={rescueCandidate.suggestedBox.lengthCm}
                      w={rescueCandidate.suggestedBox.widthCm}
                      h={rescueCandidate.suggestedBox.heightCm}
                    />
                  </div>
                  <VoidGauge pct={rescueCandidate.emptySpacePct} size="sm" />
                  <div className="flex items-center justify-between gap-2 text-caption font-medium">
                    <span className={rescueCandidate.emptySpacePct <= 50 ? 'text-ok-700' : 'text-warn-700'}>
                      {rescueCandidate.emptySpacePct}% empty
                    </span>
                    <span className="chip chip-ok">
                      €{rescueCandidate.projectedTotalCostEur.toFixed(2)} (saves €{Math.max(0, packResponse.naiveBaseline.totalCostEur - rescueCandidate.projectedTotalCostEur).toFixed(2)} vs manual)
                    </span>
                  </div>
                  <button
                    onClick={handleSendRescueRequest}
                    data-testid="ppwr-rescue"
                    disabled={isPacking}
                    className="btn btn-primary w-full mt-1"
                    title="Send a procurement request to add this size to the fleet and test it in 3D"
                  >
                    <Sparkles className="w-4 h-4" />
                    Send Procurement Request &amp; 3D Test
                  </button>
                </div>
                ) : (
                  <div className="bg-surface p-4 space-y-2">
                    <div className="text-caption text-ink-3">Custom size (box-on-demand)</div>
                    <p className="text-caption text-ink-2">
                      Not even a tailored carton can reach 50% for this combination of items. Only an Article 24 exception remains.
                    </p>
                  </div>
                )}
              </div>

              {procurementSentMessage && (
                <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 p-3.5 bg-cobalt-50 border-t border-cobalt-100 animate-rise-in">
                  <CheckCircle2 className="w-4 h-4 text-cobalt-600 shrink-0 hidden sm:block" />
                  <p className="text-caption text-cobalt-800 flex-1">{procurementSentMessage}</p>
                  <span className="chip chip-cobalt shrink-0 self-start sm:self-auto">Fleet Audit Log</span>
                </div>
              )}

              {ppwrExceptionLogged && (
                <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 p-3.5 bg-ok-50 border-t border-ok-100 animate-rise-in confirm-pulse">
                  <CheckCircle2 className="w-4 h-4 text-ok-700 shrink-0 hidden sm:block" />
                  <p className="text-caption text-ok-700 flex-1">
                    <span className="font-semibold">Exception logged: {ppwrExceptionLogged}.</span>{' '}
                    Article 24.3(b): technical impossibility of a standard format / safety of the goods. The order is approved for transport with a digital customs certificate.
                  </p>
                  <span className="chip chip-ok shrink-0 self-start sm:self-auto">Cleared for dispatch</span>
                </div>
              )}
            </section>
          )}

          {packResponse && packResponse.optimized.ppwrCompliant && (
            <div className="flex items-center justify-between gap-3 rounded-panel border border-line bg-surface px-4 py-3">
              <p className="text-caption text-ink-2">
                {registeredSignature === orderSignature(orderItems, selectedCarrierId)
                  ? 'Shipment registered in the PPWR compliance register.'
                  : 'Confirm once the parcel is packed to add it to the PPWR compliance register.'}
              </p>
              <button
                type="button"
                onClick={() => void registerShipment('PASS')}
                disabled={registeredSignature === orderSignature(orderItems, selectedCarrierId)}
                data-testid="confirm-packed"
                className="btn btn-primary btn-sm shrink-0"
              >
                <CheckCircle2 className="w-4 h-4" />
                Confirm packed
              </button>
            </div>
          )}

          {/* 3D bay with docked transport */}
          <section className="rounded-panel overflow-hidden border border-bay-line bg-bay shadow-lift">
            {packResponse && packResponse.optimized.boxes.length > 1 && (
              <div className="flex items-center gap-2 px-3 py-2 bg-bay-2 border-b border-bay-line overflow-x-auto scroll-thin-dark">
                <span className="text-caption text-bay-text shrink-0">Parcels</span>
                {packResponse.optimized.boxes.map((b, idx) => (
                  <button
                    key={idx}
                    onClick={() => {
                      setSelectedBoxIndex(idx);
                      setVisibleStep(b.items.length);
                    }}
                    data-active={selectedBoxIndex === idx}
                    data-testid={`parcel-tab-${idx + 1}`}
                    className="bay-btn h-8 shrink-0"
                  >
                    <span className="tabular-nums">#{idx + 1}</span>
                    <span className="text-white font-semibold">{b.box.code}</span>
                    <span className="opacity-70">{b.items.length} items</span>
                  </button>
                ))}
              </div>
            )}

            <div className="relative h-[360px] sm:h-[460px] xl:h-[520px] w-full">
              {isPreviewingTailoredBox && packResponse?.ppwrRescueCandidate && (
                <div className="absolute top-3 left-3 right-3 z-20 rounded-ctl bg-bay-2/95 border border-cobalt-400/50 px-3 py-2 flex items-center justify-between gap-2 text-caption backdrop-blur">
                  <div className="flex items-center gap-2 text-white">
                    <Sparkles className="w-4 h-4 text-cobalt-300 shrink-0" />
                    <span>
                      <strong>3D Test of the Tailored Carton:</strong>{' '}
                      <span className="font-mono text-cobalt-200">
                        {packResponse.ppwrRescueCandidate.suggestedBox.lengthCm}×{packResponse.ppwrRescueCandidate.suggestedBox.widthCm}×{packResponse.ppwrRescueCandidate.suggestedBox.heightCm} cm
                      </span>{' '}
                      <span className="text-[#6EE7B7]">({packResponse.ppwrRescueCandidate.emptySpacePct}% void)</span>
                    </span>
                  </div>
                  <button
                    onClick={() => setIsPreviewingTailoredBox(false)}
                    className="bay-btn h-7 text-micro shrink-0"
                  >
                    ← Back to {packResponse.optimized.boxes[0].box.code}
                  </button>
                </div>
              )}

              {currentBox ? (
                <BoxViewer3D
                  box={displayBox || currentBox.box}
                  items={currentBox.items}
                  visibleStep={visibleStep}
                  isExploded={isExploded}
                  isWireframe={isWireframe}
                  hoveredItemId={hoveredItemId}
                  onHoverItem={setHoveredItemId}
                  cameraResetKey={cameraResetKey}
                  className="h-full"
                />
              ) : isLoading ? (
                <div className="h-full flex flex-col items-center justify-center gap-3 text-bay-text">
                  <Package className="w-8 h-8 animate-pulse" />
                  <span className="text-caption">Loading catalog and scenarios…</span>
                </div>
              ) : (
                <EmptyState
                  dark
                  className="h-full"
                  icon={<Package className="w-5 h-5" />}
                  title="Nothing to pack yet"
                  hint="Scan an order, pick a scenario, or add SKUs. The engine chooses the carton and shows the loading sequence here."
                />
              )}

              {currentBox && (
                <div className="absolute top-3 right-3 z-10 flex items-center gap-2 pointer-events-none">
                  {isPacking && (
                    <span className="chip bg-cobalt-500/20 text-cobalt-200 ring-1 ring-inset ring-cobalt-400/40 animate-fade-in">
                      <Sparkles className="w-3 h-3 animate-pulse" /> Computing
                    </span>
                  )}
                  <span className="chip bg-bay-2/90 text-white ring-1 ring-inset ring-bay-line backdrop-blur">
                    <span className="text-kraft-300 font-bold">{currentBox.box.code}</span>
                    <Dim l={currentBox.box.lengthCm} w={currentBox.box.widthCm} h={currentBox.box.heightCm} className="text-bay-text" />
                  </span>
                </div>
              )}
            </div>

            {currentBox && (
              <StepControls
                currentStep={visibleStep}
                totalSteps={totalStepsInCurrentBox}
                isPlaying={isPlaying}
                isExploded={isExploded}
                isWireframe={isWireframe}
                onStepChange={setVisibleStep}
                onTogglePlay={() => setIsPlaying(prev => !prev)}
                onToggleExploded={() => setIsExploded(prev => !prev)}
                onToggleWireframe={() => setIsWireframe(prev => !prev)}
                onResetCamera={() => setCameraResetKey(k => k + 1)}
              />
            )}
          </section>
        </div>

        {/* Right: comparison + loading sequence */}
        <div className="order-3 lg:col-span-2 xl:col-span-1 grid md:grid-cols-2 xl:grid-cols-1 gap-4 items-start min-w-0">
          {packResponse && currentBox ? (
            <ComparisonCard
              naive={packResponse.naiveBaseline}
              optimizedBox={currentBox}
              rescueCandidate={packResponse.ppwrRescueCandidate}
              boxIndex={selectedBoxIndex + 1}
              totalBoxes={packResponse.optimized.boxes.length}
            />
          ) : isLoading ? (
            <div className="skeleton h-[360px] rounded-panel" />
          ) : null}

          <section className="panel">
            <div className="panel-head">
              <h3 className="panel-title">
                <Layers className="w-4 h-4 text-ink-3" />
                Loading sequence
                <span className="text-ink-4 font-normal tabular-nums">{currentBox?.items.length || 0}</span>
              </h3>
              <span className="panel-meta">Bottom to top</span>
            </div>

            {currentBox ? (
              <ol className="p-2 max-h-[420px] overflow-y-auto scroll-thin">
                {currentBox.items.map(item => {
                  const isVisible = item.stepOrder <= visibleStep;
                  const isCurrent = item.stepOrder === visibleStep;
                  const isHovered = item.instanceId === hoveredItemId;
                  return (
                    <li key={item.instanceId}>
                      <button
                        type="button"
                        onMouseEnter={() => setHoveredItemId(item.instanceId)}
                        onMouseLeave={() => setHoveredItemId(null)}
                        onFocus={() => setHoveredItemId(item.instanceId)}
                        onBlur={() => setHoveredItemId(null)}
                        onClick={() => setVisibleStep(item.stepOrder)}
                        className={`w-full text-left flex items-start gap-2.5 p-2 rounded-ctl transition-all cursor-pointer ${
                          isHovered
                            ? 'bg-cobalt-50 ring-1 ring-inset ring-cobalt-200'
                            : isCurrent
                            ? 'bg-paper/80'
                            : 'hover:bg-paper/60'
                        } ${isVisible ? '' : 'opacity-45 hover:opacity-80'}`}
                      >
                        <span
                          className={`mt-0.5 w-6 h-6 rounded-full text-micro font-bold flex items-center justify-center shrink-0 tabular-nums ${
                            isCurrent
                              ? 'bg-cobalt-500 text-white'
                              : isVisible
                              ? 'bg-inverse text-white'
                              : 'border border-dashed border-line-strong text-ink-3'
                          }`}
                        >
                          {item.stepOrder}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            <Swatch color={item.color} />
                            <span className="text-small font-medium text-ink truncate">{item.name}</span>
                          </span>
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-0.5 text-micro text-ink-3">
                            <Dim l={item.dx} w={item.dz} h={item.dy} />
                            <span className="tabular-nums">{item.weightKg} kg</span>
                            <span className="tabular-nums">at y {item.y} cm</span>
                            {item.fragile && <span className="chip chip-warn h-[18px] px-1.5">Fragile</span>}
                            {item.uprightOnly && <span className="chip chip-cobalt h-[18px] px-1.5">Upright</span>}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <EmptyState
                icon={<Layers className="w-5 h-5" />}
                title="No parcel packed"
                hint="The step-by-step loading order appears once an order is packed."
                className="py-8"
              />
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
