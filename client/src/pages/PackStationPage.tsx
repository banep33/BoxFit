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
import { fetchCatalog, fetchPresets, packOrderApi, createBox, logIdealBox } from '../api/client.js';
import { PackKpiBar } from '../components/PackKpiBar.js';
import { ComparisonCard } from '../components/ComparisonCard.js';
import { BoxViewer3D } from '../components/BoxViewer3D.js';
import { StepControls } from '../components/StepControls.js';
import { ItemBadge } from '../components/ItemBadge.js';
import { playScannerBeep } from '../utils/beep.js';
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
    try {
      setIsPacking(true);
      setError(null);
      setPpwrExceptionLogged(null);
      setIsPreviewingTailoredBox(false);
      setProcurementSentMessage(null);
      const res = await packOrderApi({
        items,
        carrierId
      });
      setPackResponse(res);
      setSelectedBoxIndex(0);
      const totalSteps = res.optimized.boxes[0]?.items.length || 1;
      setVisibleStep(totalSteps);
      setIsPlaying(false);
    } catch (err: any) {
      setError(err.message || 'Error packing order');
    } finally {
      setIsPacking(false);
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
      setProcurementSentMessage(`Zahtev za novu kutiju (${rescue.suggestedBox.lengthCm}×${rescue.suggestedBox.widthCm}×${rescue.suggestedBox.heightCm} cm) poslat u nabavku i evidentiran u Fleet Audit izveštaju! Fizički paket se pakuje u ${box.box.code}.`);
      setIsPreviewingTailoredBox(true);
    } catch (err: any) {
      console.warn('Procurement logging error:', err);
    }
  };

  const handleLogException = async () => {
    const excId = `PPWR-EXC-2026-${Math.floor(1000 + Math.random() * 9000)}`;
    setPpwrExceptionLogged(excId);
    playScannerBeep();

    if (packResponse && packResponse.optimized.boxes[0]) {
      const box = packResponse.optimized.boxes[0];
      const rescue = packResponse.ppwrRescueCandidate;
      const idealL = rescue?.suggestedBox.lengthCm || box.box.lengthCm;
      const idealW = rescue?.suggestedBox.widthCm || box.box.widthCm;
      const idealH = rescue?.suggestedBox.heightCm || box.box.heightCm;
      const savings = rescue?.projectedSavingsEur || 3.50;

      try {
        await logIdealBox({
          orderId: scannedOrderId || 'ORD-2026-9041',
          usedBoxCode: box.box.code,
          voidSpacePct: box.emptySpacePct,
          idealLengthCm: idealL,
          idealWidthCm: idealW,
          idealHeightCm: idealH,
          potentialSavingsEur: savings
        });
      } catch (err) {
        console.warn('Procurement logging error:', err);
      }
    }
  };

  const currentBox = packResponse?.optimized.boxes[selectedBoxIndex];
  const displayBox = (isPreviewingTailoredBox && packResponse?.ppwrRescueCandidate)
    ? packResponse.ppwrRescueCandidate.suggestedBox
    : currentBox?.box;
  const totalStepsInCurrentBox = currentBox?.items.length || 1;

  const filteredProducts = products.filter(
    p =>
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.sku.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.category.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-3.5">
      {/* Top Presets & Real-Time Barcode Scanner Control Bar */}
      <div className={`bg-white rounded-xl border p-2.5 sm:p-3 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3 transition-colors duration-200 ${
        scanFlash ? 'border-emerald-500 bg-emerald-50/40 ring-2 ring-emerald-400' : 'border-slate-200'
      }`}>
        {/* Preset Chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          {inspectedFromAuditId && onBackToAudit && (
            <button
              onClick={onBackToAudit}
              className="px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 transition-colors flex items-center gap-1 mr-1 cursor-pointer"
              title="Return to Batch Fleet Audit"
            >
              <span>← Fleet Audit ({inspectedFromAuditId})</span>
            </button>
          )}
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mr-1 hidden sm:inline">
            Presets:
          </span>
          {presets.map(preset => {
            const isSelected = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                onClick={() => handlePresetClick(preset)}
                data-testid={`preset-${preset.id}`}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                  isSelected
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-100 hover:bg-slate-200/80 text-slate-700'
                }`}
                title={preset.description}
              >
                <span>{preset.name}</span>
                <span
                  className={`text-[9px] px-1 py-0.2 rounded font-mono ${
                    isSelected ? 'bg-indigo-700 text-indigo-100' : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {preset.badge}
                </span>
              </button>
            );
          })}
        </div>

        {/* Real-time Barcode Scanner Simulator */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 px-2.5 py-1 rounded-lg">
            <Barcode className="w-3.5 h-3.5 text-indigo-600" />
            <input
              type="text"
              value={scannedOrderId}
              onChange={e => setScannedOrderId(e.target.value)}
              className="bg-transparent text-xs font-mono font-bold text-slate-800 w-28 focus:outline-none"
              title="Barcode Order ID"
            />
          </div>

          <button
            onClick={handleSimulateScan}
            data-testid="scan-order"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
            title="Simulate barcode scanner beep and pack order live"
          >
            <Barcode className="w-3.5 h-3.5" />
            <span>[BEEP] Scan Order</span>
          </button>

          {onOpenMobileModal && (
            <button
              onClick={() => onOpenMobileModal(scannedOrderId, activePresetId)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs border border-indigo-200 transition-colors shadow-sm cursor-pointer"
              title="Prikaži QR kod ove otpremnice za skeniranje telefonom"
            >
              <QrCode className="w-3.5 h-3.5 text-indigo-600" />
              <span>📱 QR Otpremnica</span>
            </button>
          )}
        </div>
      </div>

      {/* Main 3-Column Work Area */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* Left Column: Segmented Order Builder (3 cols on lg) */}
        <div className="lg:col-span-3 space-y-3">
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            {/* Segmented Tab Header */}
            <div className="p-2 border-b border-slate-100 bg-slate-50/80 flex items-center gap-1">
              <button
                onClick={() => setLeftTab('cart')}
                className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                  leftTab === 'cart'
                    ? 'bg-white text-indigo-700 shadow-sm border border-slate-200/80'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Package className="w-3.5 h-3.5" />
                <span>Order Cart ({orderItems.reduce((acc, it) => acc + it.quantity, 0)})</span>
              </button>
              <button
                onClick={() => setLeftTab('catalog')}
                className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                  leftTab === 'catalog'
                    ? 'bg-white text-indigo-700 shadow-sm border border-slate-200/80'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add SKU ({products.length})</span>
              </button>
            </div>

            {/* TAB 1: Active Cart View */}
            {leftTab === 'cart' && (
              <div className="p-3 space-y-3">
                {/* Carrier Selector */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                    <Truck className="w-3 h-3 text-indigo-600" /> Courier DIM Tariffs
                  </label>
                  <select
                    value={selectedCarrierId}
                    onChange={e => handleCarrierChange(e.target.value)}
                    className="w-full text-xs font-medium border border-slate-200 rounded-lg p-1.5 bg-slate-50 text-slate-900 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  >
                    {carriers.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Items in Cart */}
                <div className="space-y-1.5 max-h-[300px] overflow-y-auto pr-1">
                  {orderItems.length === 0 ? (
                    <div className="text-center py-8 text-slate-400 text-xs">
                      Cart is empty.<br />Click a preset or switch to "Add SKU".
                    </div>
                  ) : (
                    orderItems.map(item => {
                      const prod = products.find(p => p.id === item.productId);
                      if (!prod) return null;
                      return (
                        <div
                          key={item.productId}
                          className="flex items-center justify-between p-2 rounded-lg bg-slate-50 border border-slate-200/80 text-xs"
                        >
                          <div className="min-w-0 pr-1.5">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: prod.color }}
                              />
                              <span className="font-semibold text-slate-900 truncate">
                                {prod.name}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-500 font-mono">
                              {prod.lengthCm}×{prod.widthCm}×{prod.heightCm}cm • {prod.weightKg}kg
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              onClick={() => handleQuantityChange(prod.id, -1)}
                              data-testid={`qty-dec-${prod.id}`}
                              aria-label={`Decrease quantity of ${prod.name}`}
                              className="w-5 h-5 rounded bg-white border border-slate-300 flex items-center justify-center text-slate-600 hover:bg-slate-100"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-4 text-center font-bold text-slate-800 text-xs">
                              {item.quantity}
                            </span>
                            <button
                              onClick={() => handleQuantityChange(prod.id, 1)}
                              data-testid={`qty-inc-${prod.id}`}
                              aria-label={`Increase quantity of ${prod.name}`}
                              className="w-5 h-5 rounded bg-white border border-slate-300 flex items-center justify-center text-slate-600 hover:bg-slate-100"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Cart Action Buttons */}
                <div className="pt-2 border-t border-slate-100 space-y-1.5">
                  <button
                    onClick={() => triggerPack(orderItems, selectedCarrierId)}
                    data-testid="recalculate"
                    disabled={orderItems.length === 0 || isPacking}
                    className="w-full py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-xs shadow-sm transition-colors flex items-center justify-center gap-1.5"
                  >
                    <Package className="w-3.5 h-3.5" />
                    <span>{isPacking ? 'Packing...' : 'Recalculate 3D'}</span>
                  </button>

                  {orderItems.length > 0 && (
                    <button
                      onClick={handleClearOrder}
                      data-testid="clear-cart"
                      className="w-full text-center text-[11px] text-slate-400 hover:text-rose-600 transition-colors py-0.5"
                    >
                      Clear All Items
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: SKU Catalog Quick Add */}
            {leftTab === 'catalog' && (
              <div className="p-3 space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search SKU..."
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  />
                </div>

                <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-1">
                  {filteredProducts.map(prod => (
                    <div
                      key={prod.id}
                      className="flex items-center justify-between p-2 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200/80 text-xs transition-colors"
                    >
                      <div className="min-w-0 pr-1.5">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: prod.color }}
                          />
                          <span className="font-semibold text-slate-900 truncate">
                            {prod.name}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500 font-mono">
                          {prod.sku} • {prod.lengthCm}×{prod.widthCm}×{prod.heightCm}cm
                        </div>
                      </div>

                      <button
                        onClick={() => handleQuantityChange(prod.id, 1)}
                        className="px-2 py-1 rounded bg-white border border-slate-300 hover:bg-indigo-50 text-indigo-700 font-bold text-xs shrink-0 transition-colors"
                      >
                        + Add
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Center Column: Interactive 3D Viewport (6 cols on lg) */}
        <div className="lg:col-span-6 space-y-3">
          {packResponse && (
            <PackKpiBar
              packResponse={packResponse}
              isExceptionLogged={!!ppwrExceptionLogged}
              exceptionId={ppwrExceptionLogged}
            />
          )}

          {/* EU PPWR Rescue Candidate Banner if current fleet violates PPWR */}
          {packResponse && packResponse.ppwrRescueCandidate && !packResponse.optimized.ppwrCompliant && (
            <div className="bg-gradient-to-br from-amber-50/90 via-orange-50/70 to-rose-50/50 border border-amber-300 rounded-xl p-3.5 shadow-sm space-y-3 animate-in fade-in">
              {/* Header */}
              <div className="flex items-center justify-between gap-2 border-b border-amber-200/60 pb-2">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-rose-100 border border-rose-200 flex items-center justify-center text-rose-600 shrink-0">
                    <ShieldAlert className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-rose-800 uppercase tracking-wide flex items-center gap-1.5 flex-wrap">
                      <span>EU PPWR Prekoračenje Praznog Prostora</span>
                      <span className="font-mono bg-rose-200/80 text-rose-900 px-1.5 py-0.2 rounded text-[11px] font-bold">
                        {packResponse.optimized.avgEmptySpacePct}% &gt; 50%
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      Nijedna standardna kutija iz flote ne ispunjava normu. Izaberite operativnu proceduru:
                    </p>
                  </div>
                </div>
              </div>

              {/* Comparison Spec Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {/* Physical Box */}
                <div className="p-2.5 rounded-lg bg-white/80 border border-amber-200 space-y-1">
                  <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    Najmanja postojeća kutija na polici:
                  </div>
                  <div className="flex items-baseline justify-between">
                    <span className="font-extrabold text-slate-900 font-mono text-sm">
                      {packResponse.optimized.boxes[0].box.code}
                    </span>
                    <span className="text-[11px] text-slate-500 font-mono">
                      {packResponse.optimized.boxes[0].box.lengthCm}×{packResponse.optimized.boxes[0].box.widthCm}×{packResponse.optimized.boxes[0].box.heightCm} cm
                    </span>
                  </div>
                  <div className="text-[11px] text-rose-600 font-semibold">
                    {packResponse.optimized.avgEmptySpacePct}% prazno (BOX-XS do M su premale)
                  </div>
                </div>

                {/* Custom Box */}
                <div className="p-2.5 rounded-lg bg-white/80 border border-indigo-200 space-y-1">
                  <div className="text-[10px] font-bold text-indigo-600 uppercase tracking-wider">
                    Dimenzije po meri (Box-on-Demand):
                  </div>
                  <div className="flex items-baseline justify-between">
                    <span className="font-extrabold text-indigo-900 font-mono text-sm">
                      Krojena Ambalaža
                    </span>
                    <span className="text-[11px] text-indigo-700 font-mono">
                      {packResponse.ppwrRescueCandidate.suggestedBox.lengthCm}×{packResponse.ppwrRescueCandidate.suggestedBox.widthCm}×{packResponse.ppwrRescueCandidate.suggestedBox.heightCm} cm
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className={packResponse.ppwrRescueCandidate.emptySpacePct <= 50 ? 'text-emerald-600 font-semibold' : 'text-amber-700 font-semibold'}>
                      {packResponse.ppwrRescueCandidate.emptySpacePct}% prazno
                    </span>
                    <span className="font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 rounded">
                      €{packResponse.ppwrRescueCandidate.projectedTotalCostEur.toFixed(2)} (ušteda €{Math.max(0, packResponse.naiveBaseline.totalCostEur - packResponse.ppwrRescueCandidate.projectedTotalCostEur).toFixed(2)} vs Manual)
                    </span>
                  </div>
                </div>
              </div>

              {/* Dual Action Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
                <button
                  onClick={handleLogException}
                  data-testid="ppwr-exception"
                  className="w-full py-2 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-sm transition-all flex items-center justify-center gap-1.5 cursor-pointer text-center"
                  title="Zapakuj u najmanju dostupnu kutiju i zabeleži zakonski izuzetak po Članu 24 EU PPWR za carinu"
                >
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                  <span>📦 Pakuj u {packResponse.optimized.boxes[0].box.code} + Član 24 Izuzetak</span>
                </button>

                <button
                  onClick={handleSendRescueRequest}
                  data-testid="ppwr-rescue"
                  disabled={isPacking}
                  className="w-full py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-xs shadow-sm transition-all flex items-center justify-center gap-1.5 cursor-pointer text-center"
                  title="Pošalji zahtev nabavci za uvrštavanje ove dimenzije u flotu i testiraj u 3D"
                >
                  <Sparkles className="w-3.5 h-3.5 text-indigo-200 shrink-0" />
                  <span>📝 Pošalji Zahtev Nabavci & 3D Test</span>
                </button>
              </div>

              {/* Procurement Request Confirmation */}
              {procurementSentMessage && (
                <div className="p-2.5 bg-indigo-50 border border-indigo-300 rounded-lg flex items-center justify-between animate-in fade-in duration-300">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-indigo-600 shrink-0" />
                    <div className="text-xs">
                      <span className="font-bold text-indigo-900">Zahtev za Nabavku Evidentiran:</span>{' '}
                      <span className="text-indigo-800 text-[11px]">{procurementSentMessage}</span>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono font-bold bg-indigo-200 text-indigo-900 px-2 py-0.5 rounded shrink-0">
                    FLEET AUDIT LOG
                  </span>
                </div>
              )}

              {/* Exception Confirmation */}
              {ppwrExceptionLogged && (
                <div className="p-2.5 bg-emerald-50 border border-emerald-300 rounded-lg flex items-center justify-between animate-in fade-in duration-300">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <div className="text-xs">
                      <span className="font-bold text-emerald-900">
                        Audit Izuzetak Evidentiran [{ppwrExceptionLogged}]:
                      </span>{' '}
                      <span className="text-emerald-800 text-[11px]">
                        Član 24.3(b) - Tehnička nemogućnost standardnog formata / bezbednost robe. Porudžbina je odobrena za transport u {packResponse.optimized.boxes[0].box.code}.
                      </span>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono font-bold bg-emerald-200 text-emerald-900 px-2 py-0.5 rounded shrink-0">
                    COMPLIANT FOR DISPATCH
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Multi-Box Tabs if boxes.length > 1 */}
          {packResponse && packResponse.optimized.boxes.length > 1 && (
            <div className="flex items-center gap-2 bg-white p-2 rounded-xl border border-slate-200 shadow-sm">
              <span className="text-xs font-bold text-slate-500 uppercase px-2">
                Multi-Box Parcels:
              </span>
              {packResponse.optimized.boxes.map((b, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    setSelectedBoxIndex(idx);
                    setVisibleStep(b.items.length);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    selectedBoxIndex === idx
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Parcel #{idx + 1}: {b.box.code} ({b.items.length} items)
                </button>
              ))}
            </div>
          )}

          {/* 3D Viewport Container */}
          <div className="h-[490px] w-full rounded-xl overflow-hidden relative">
            {/* 3D Test Mode Banner Overlay */}
            {isPreviewingTailoredBox && packResponse?.ppwrRescueCandidate && (
              <div className="absolute top-3 left-3 right-3 z-10 bg-indigo-950/90 border border-indigo-500/60 rounded-xl px-3 py-2 flex items-center justify-between text-xs backdrop-blur shadow-lg animate-in fade-in">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-indigo-300 animate-pulse shrink-0" />
                  <div>
                    <span className="font-bold text-white">3D Test Krojene Kutije:</span>{' '}
                    <span className="text-indigo-200 font-mono">
                      {packResponse.ppwrRescueCandidate.suggestedBox.lengthCm}×{packResponse.ppwrRescueCandidate.suggestedBox.widthCm}×{packResponse.ppwrRescueCandidate.suggestedBox.heightCm} cm
                    </span>{' '}
                    <span className="text-emerald-400 font-semibold">({packResponse.ppwrRescueCandidate.emptySpacePct}% void)</span>
                  </div>
                </div>
                <button
                  onClick={() => setIsPreviewingTailoredBox(false)}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold border border-slate-600 transition-colors shrink-0 cursor-pointer"
                >
                  ← Vrati na {packResponse.optimized.boxes[0].box.code} (sa police)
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
              />
            ) : (
              <div className="h-full flex flex-col items-center justify-center bg-slate-900 text-slate-400 rounded-xl p-6 text-center">
                <Package className="w-12 h-12 text-slate-600 mb-2 animate-pulse" />
                <p className="text-sm font-medium">Select an order preset or add items to preview 3D packing.</p>
              </div>
            )}
          </div>

          {/* Step Controls Bar */}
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
        </div>

        {/* Right Column: Comparison & Sequence Guide (3 cols on lg) */}
        <div className="lg:col-span-3 space-y-3">
          {packResponse && currentBox && (
            <ComparisonCard
              naive={packResponse.naiveBaseline}
              optimizedBox={currentBox}
              rescueCandidate={packResponse.ppwrRescueCandidate}
              boxIndex={selectedBoxIndex + 1}
              totalBoxes={packResponse.optimized.boxes.length}
            />
          )}

          {/* Step-by-Step Packing Guide */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-3.5 space-y-2">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div className="flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-indigo-600" />
                <span className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Packing Sequence ({currentBox?.items.length || 0})
                </span>
              </div>
              <span className="text-[11px] text-slate-400">Bottom → Top</span>
            </div>

            {currentBox ? (
              <div className="space-y-1.5 max-h-[380px] overflow-y-auto pr-1">
                {currentBox.items.map((item, idx) => {
                  const isVisible = item.stepOrder <= visibleStep;
                  const isHovered = item.instanceId === hoveredItemId;
                  return (
                    <div
                      key={item.instanceId}
                      onMouseEnter={() => setHoveredItemId(item.instanceId)}
                      onMouseLeave={() => setHoveredItemId(null)}
                      onClick={() => setVisibleStep(item.stepOrder)}
                      className={`p-2 rounded-lg border text-xs cursor-pointer transition-all ${
                        isHovered
                          ? 'bg-indigo-50 border-indigo-400 shadow-sm'
                          : isVisible
                          ? 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                          : 'bg-white border-slate-100 opacity-40 hover:opacity-75'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-0.5">
                        <div className="flex items-center gap-1.5 truncate">
                          <span className="w-4 h-4 rounded-full bg-slate-200 text-slate-700 text-[10px] font-bold flex items-center justify-center shrink-0">
                            {item.stepOrder}
                          </span>
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: item.color }}
                          />
                          <span className="font-bold text-slate-900 truncate">
                            {item.name}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono text-slate-500 shrink-0">
                          y={item.y}cm
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1 text-[10px] text-slate-500 pl-6">
                        <span>{item.dx}×{item.dz}×{item.dy} cm</span>
                        <span>•</span>
                        <span>{item.weightKg} kg</span>
                        {item.fragile && (
                          <span className="text-amber-700 font-semibold">• Fragile</span>
                        )}
                        {item.uprightOnly && (
                          <span className="text-blue-700 font-semibold">• Upright</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-8 text-slate-400 text-xs">
                No packed parcel loaded.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
