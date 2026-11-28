import React, { useState, useEffect, useRef } from 'react';
import { BoxViewer3D } from './BoxViewer3D.js';
import { BoxType, CarrierTariff, DemoPreset, OrderItemInput, PackResponse, PlacedItem, Product } from '@boxfit/shared';
import { fetchCatalog, fetchPresets, packOrderApi } from '../api/client.js';
import { playScannerBeep } from '../utils/beep.js';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Smartphone,
  Barcode,
  Camera,
  CameraOff,
  CheckCircle2,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Layers,
  Sparkles,
  ArrowRight,
  Box,
  RotateCcw,
  Monitor,
  Package,
  ShieldCheck,
  Scale,
  RefreshCw,
  FileText,
  Check,
  QrCode,
  Keyboard
} from 'lucide-react';

interface HandheldMobileViewProps {
  packResponse?: PackResponse | null;
  orderId?: string;
  onScanNextOrder?: () => void;
  onExitMobileMode?: () => void;
}

type MobileStage = 'scan' | 'manifest' | 'pack';

export const HandheldMobileView: React.FC<HandheldMobileViewProps> = ({
  packResponse: initialPackResponse = null,
  orderId: initialOrderId = 'ORD-2026-0042',
  onExitMobileMode
}) => {
  // 3-Stage Mobile Flow State
  const [stage, setStage] = useState<MobileStage>('scan');
  const [catalogProducts, setCatalogProducts] = useState<Product[]>([]);
  const [presets, setPresets] = useState<DemoPreset[]>([]);
  const [selectedCarrierId, setSelectedCarrierId] = useState<string>('eu-express');

  // Camera State
  const [isCameraActive, setIsCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);

  // Scanned Order State
  const [currentOrderId, setCurrentOrderId] = useState<string>(initialOrderId);
  const [scannedItems, setScannedItems] = useState<OrderItemInput[]>([]);
  const [packResult, setPackResult] = useState<PackResponse | null>(initialPackResponse);
  const [isPacking, setIsPacking] = useState<boolean>(false);

  // 3D Viewport Controls
  const [visibleStep, setVisibleStep] = useState<number>(1);
  const [isExploded, setIsExploded] = useState<boolean>(false);
  const [isWireframe, setIsWireframe] = useState<boolean>(false);
  const [hoveredItemId, setHoveredItemId] = useState<string | null>(null);
  const [scanFlash, setScanFlash] = useState<boolean>(false);
  const [isOrderSealed, setIsOrderSealed] = useState<boolean>(false);
  const [showManualFallback, setShowManualFallback] = useState<boolean>(false);

  // Load initial catalog & presets
  useEffect(() => {
    async function loadData() {
      try {
        const [cat, pres] = await Promise.all([fetchCatalog(), fetchPresets()]);
        setCatalogProducts(cat.products);
        setPresets(pres);
        if (cat.carriers[0]) setSelectedCarrierId(cat.carriers[0].id);

        // Check if opened with pre-filled order in URL
        const params = new URLSearchParams(window.location.search);
        const presetParam = params.get('preset');
        const orderParam = params.get('orderId');

        if (orderParam || presetParam) {
          const matched = pres.find(p => p.id === presetParam);
          const chosenItems = matched ? matched.items : pres[0]?.items || [];
          if (orderParam) setCurrentOrderId(orderParam);
          if (chosenItems.length > 0) {
            setScannedItems(chosenItems);
            // Start at manifest screen so user can confirm
            setStage('manifest');
            playScannerBeep();
          }
        }
      } catch (e) {}
    }
    loadData();
  }, []);

  // Camera scanner lifecycle
  useEffect(() => {
    let qrScanner: Html5Qrcode | null = null;

    if (isCameraActive && stage === 'scan') {
      qrScanner = new Html5Qrcode('mobile-camera-reader');
      scannerRef.current = qrScanner;

      qrScanner
        .start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: { width: 220, height: 220 }
          },
          (decodedText) => {
            handleCodeScanned(decodedText);
          },
          () => {} // Frame error ignore
        )
        .catch((err) => {
          setCameraError('Kamera nije dostupna ili dozvoljena u browseru. Koristite demo dugmad ispod.');
          setIsCameraActive(false);
        });
    }

    return () => {
      if (qrScanner && qrScanner.isScanning) {
        qrScanner.stop().then(() => qrScanner?.clear()).catch(() => {});
      }
    };
  }, [isCameraActive, stage]);

  const stopActiveCamera = async () => {
    if (scannerRef.current && scannerRef.current.isScanning) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch (e) {}
    }
    scannerRef.current = null;
    setIsCameraActive(false);
  };

  const handleCodeScanned = async (codeText: string) => {
    await stopActiveCamera();
    playScannerBeep();
    if (navigator.vibrate) navigator.vibrate([100, 50, 100]);
    setScanFlash(true);
    setTimeout(() => setScanFlash(false), 300);

    let detectedOrderId = `ORD-2026-${Math.floor(1000 + Math.random() * 9000)}`;
    let matchedPreset: DemoPreset | undefined;

    // Check if code contains URL parameters
    if (codeText.includes('orderId=') || codeText.includes('preset=')) {
      try {
        const url = new URL(codeText.startsWith('http') ? codeText : `http://localhost/${codeText}`);
        const oId = url.searchParams.get('orderId');
        const pId = url.searchParams.get('preset');
        if (oId) detectedOrderId = oId;
        if (pId) matchedPreset = presets.find(p => p.id === pId);
      } catch (e) {}
    } else {
      // Direct string match
      matchedPreset = presets.find(p => p.id === codeText || p.name.toLowerCase().includes(codeText.toLowerCase()));
      if (codeText.startsWith('ORD-')) detectedOrderId = codeText;
    }

    const itemsToPack = matchedPreset ? matchedPreset.items : (presets[0]?.items || [
      { productId: catalogProducts[0]?.id || 'p-1', quantity: 1 },
      { productId: catalogProducts[1]?.id || 'p-2', quantity: 2 }
    ]);

    setCurrentOrderId(detectedOrderId);
    setScannedItems(itemsToPack);
    setStage('manifest'); // Transition to Step 2: Show list of products
  };

  const handleSelectDemoPreset = (preset: DemoPreset) => {
    playScannerBeep();
    setScanFlash(true);
    setTimeout(() => setScanFlash(false), 250);
    const nextNum = Math.floor(1000 + Math.random() * 9000);
    setCurrentOrderId(`ORD-2026-${nextNum}`);
    setScannedItems(preset.items);
    setStage('manifest');
  };

  const handleConfirmAndPack = async () => {
    if (scannedItems.length === 0) return;
    try {
      setIsPacking(true);
      playScannerBeep();
      const res = await packOrderApi({
        items: scannedItems,
        carrierId: selectedCarrierId
      });
      setPackResult(res);
      const totalSteps = res.optimized.boxes[0]?.items.length || 1;
      setVisibleStep(totalSteps);
      setIsOrderSealed(false);
      setStage('pack'); // Transition to Step 3: Show 3D Packing
    } catch (err: any) {
      alert('Greška pri pakovanju: ' + (err.message || 'Nepoznata greška'));
    } finally {
      setIsPacking(false);
    }
  };

  const currentBox = packResult?.optimized.boxes[0];
  const totalSteps = currentBox?.items.length || 1;
  const currentItem = currentBox?.items.find(it => it.stepOrder === visibleStep);

  // Compute manifest stats
  const manifestItemsDetailed = scannedItems.map(item => {
    const prod = catalogProducts.find(p => p.id === item.productId);
    return { item, prod };
  });

  const totalManifestWeight = manifestItemsDetailed.reduce(
    (sum, cur) => sum + (cur.prod?.weightKg || 0) * cur.item.quantity,
    0
  );
  const totalManifestUnits = scannedItems.reduce((sum, cur) => sum + cur.quantity, 0);

  return (
    <div
      className={`h-[100dvh] max-h-[100dvh] w-full max-w-md mx-auto bg-slate-950 text-white overflow-hidden shadow-2xl transition-all duration-200 flex flex-col justify-between ${
        scanFlash ? 'ring-4 ring-emerald-400 ring-inset' : ''
      }`}
    >
      {/* Handheld Header Bar */}
      <div className="bg-slate-900 border-b border-slate-800 p-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-indigo-600 flex items-center justify-center text-white shrink-0">
            <Barcode className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-bold tracking-wider uppercase text-indigo-400">
                Warehouse Scanner
              </span>
              <span className="text-xs font-mono font-bold text-white bg-slate-800 px-1.5 py-0.2 rounded border border-slate-700">
                {currentOrderId}
              </span>
            </div>
            <div className="text-[10px] text-slate-400 font-semibold flex items-center gap-1">
              {stage === 'scan' && '📷 Čeka skeniranje barkoda'}
              {stage === 'manifest' && <span className="text-amber-400">📋 Provera artikala pre slaganja</span>}
              {stage === 'pack' && <span className="text-emerald-400">📦 3D Uputstvo spremno</span>}
            </div>
          </div>
        </div>

        {onExitMobileMode && (
          <button
            onClick={onExitMobileMode}
            className="flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 px-2.5 py-1.5 rounded-lg transition-colors border border-slate-700 cursor-pointer"
          >
            <Monitor className="w-3.5 h-3.5" />
            <span>Desktop</span>
          </button>
        )}
      </div>

      {/* ─────────────────────────────────────────────────────────────
          STAGE 1: SCANNER MODE (Camera Viewfinder + Demo Barcodes)
          ───────────────────────────────────────────────────────────── */}
      {stage === 'scan' && (
        <div className="flex-1 p-4 flex flex-col justify-between space-y-4 animate-in fade-in">
          <div className="space-y-3">
            {/* Camera Viewfinder Box */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 text-center space-y-3 overflow-hidden relative">
              {isCameraActive ? (
                <div className="space-y-3">
                  <div
                    id="mobile-camera-reader"
                    className="w-full h-60 rounded-xl overflow-hidden bg-black border border-indigo-500/50 shadow-inner"
                  />
                  <button
                    onClick={stopActiveCamera}
                    className="py-2 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs transition-colors flex items-center justify-center gap-1.5 mx-auto cursor-pointer"
                  >
                    <CameraOff className="w-3.5 h-3.5 text-rose-400" />
                    <span>Isključi Kameru</span>
                  </button>
                </div>
              ) : (
                <div className="py-6 space-y-3">
                  <div className="w-14 h-14 rounded-2xl bg-indigo-600/20 border border-indigo-500/40 text-indigo-400 flex items-center justify-center mx-auto shadow-lg animate-pulse">
                    <Camera className="w-7 h-7" />
                  </div>
                  <div>
                    <h3 className="font-bold text-white text-sm">
                      Skenirajte QR Kod ili Barkod
                    </h3>
                    <p className="text-[11px] text-slate-400 max-w-xs mx-auto pt-1 leading-relaxed">
                      Uperite kameru u otpremnicu sa ekrana računara ili paketa za automatsko učitavanje artikala.
                    </p>
                  </div>

                  {cameraError && (
                    <div className="p-2 rounded-lg bg-rose-950/60 border border-rose-800/80 text-[11px] text-rose-300">
                      {cameraError}
                    </div>
                  )}

                  <button
                    onClick={() => {
                      setCameraError(null);
                      setIsCameraActive(true);
                    }}
                    className="py-3 px-5 rounded-xl bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-white font-extrabold text-xs shadow-lg transition-all flex items-center justify-center gap-2 mx-auto cursor-pointer active:scale-95"
                  >
                    <Camera className="w-4 h-4" />
                    <span>Pokreni Kameru za Skeniranje</span>
                  </button>
                </div>
              )}
            </div>

            {/* Professional WMS Manual Fallback (Collapsible for Clean Presentation) */}
            <div className="space-y-2 pt-1 border-t border-slate-900">
              <button
                type="button"
                onClick={() => setShowManualFallback(prev => !prev)}
                className="w-full py-1.5 px-2 rounded-lg bg-slate-900/60 hover:bg-slate-800 text-slate-400 hover:text-slate-200 text-[11px] font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer border border-slate-800/60"
              >
                <Keyboard className="w-3.5 h-3.5 text-indigo-400" />
                <span>{showManualFallback ? 'Sakrij ručni unos' : 'Ručni unos barkoda (Fallback za oštećen kod)'}</span>
              </button>

              {showManualFallback && (
                <div className="space-y-1.5 animate-in fade-in slide-in-from-top-1 duration-150">
                  {presets.map(pres => (
                    <button
                      key={pres.id}
                      onClick={() => handleSelectDemoPreset(pres)}
                      className="w-full p-2.5 rounded-xl bg-slate-900 hover:bg-slate-850 active:bg-slate-800 border border-slate-800 hover:border-slate-700 text-left transition-all flex items-center justify-between group cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-slate-800 group-hover:bg-indigo-600/30 text-indigo-400 flex items-center justify-center shrink-0">
                          <Barcode className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            {pres.name}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            {pres.items.length} stavki • {pres.badge}
                          </div>
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-indigo-400 group-hover:translate-x-0.5 transition-all shrink-0" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="text-center text-[10px] text-slate-500 pb-1">
            BoxFit 3D Mobile Terminal • Integrisano sa magacinskim skenerima
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          STAGE 2: MANIFEST CONFIRMATION (Product List & Pack Trigger)
          ───────────────────────────────────────────────────────────── */}
      {stage === 'manifest' && (
        <div className="flex-1 p-4 flex flex-col justify-between space-y-4 animate-in fade-in">
          <div className="space-y-3.5">
            {/* Scanned Success Banner */}
            <div className="p-3 bg-gradient-to-r from-emerald-950/80 to-slate-900 border border-emerald-500/40 rounded-2xl flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs font-bold text-white">
                    Otpremnica #{currentOrderId}
                  </div>
                  <div className="text-[11px] text-emerald-300 font-medium">
                    Skenirano: {totalManifestUnits} kom ({totalManifestWeight.toFixed(2)} kg)
                  </div>
                </div>
              </div>
              <button
                onClick={() => setStage('scan')}
                className="text-[11px] text-slate-400 hover:text-white bg-slate-800 px-2 py-1 rounded-lg border border-slate-700"
              >
                Poništi
              </button>
            </div>

            {/* List of Products (Manifest) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold text-slate-400 px-1">
                <span className="uppercase tracking-wider text-[10px]">Artikli za pakovanje:</span>
                <span className="text-[10px] text-indigo-400 font-mono">{scannedItems.length} SKU</span>
              </div>

              <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
                {manifestItemsDetailed.map(({ item, prod }) => {
                  if (!prod) return null;
                  return (
                    <div
                      key={item.productId}
                      className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/20"
                          style={{ backgroundColor: prod.color }}
                        />
                        <div className="min-w-0">
                          <div className="font-bold text-xs text-white truncate">
                            {prod.name}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            {prod.lengthCm}×{prod.widthCm}×{prod.heightCm}cm • {prod.weightKg}kg
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {prod.fragile && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                            Fragile
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded-lg bg-indigo-900/60 text-indigo-200 border border-indigo-700/60 font-mono font-bold text-xs">
                          ×{item.quantity}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Regulatory Notice */}
            <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 text-xs text-slate-400 space-y-1">
              <div className="flex items-center gap-1.5 text-indigo-400 font-bold text-[11px]">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>EU PPWR Validacija Ambalaže</span>
              </div>
              <p className="text-[11px] leading-relaxed">
                Algoritam će izabrati najmanju kutiju koja garantuje zaštitu artikala i popunjenost prostora $\ge 50\%$.
              </p>
            </div>
          </div>

          {/* Action Button: Confirm & Pack */}
          <div className="space-y-2 pt-2">
            <button
              onClick={handleConfirmAndPack}
              disabled={isPacking}
              className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-indigo-600 hover:from-emerald-400 hover:to-indigo-500 active:scale-[0.98] text-white font-black text-xs uppercase tracking-wider shadow-xl transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-emerald-200" />
              <span>{isPacking ? '3D Algoritam Računa...' : 'Potvrdi & Izaberi Najbolju Kutiju'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              onClick={() => setStage('scan')}
              className="w-full text-center text-xs text-slate-500 hover:text-slate-300 py-1"
            >
              Vrati se na skeniranje
            </button>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          STAGE 3: 3D PACKING INSTRUCTIONS & COMPLIANCE
          ───────────────────────────────────────────────────────────── */}
      {stage === 'pack' && currentBox && (
        <div className="flex-1 flex flex-col justify-between animate-in fade-in">
          {/* Compact Top Status Bar */}
          <div className="p-2.5 bg-gradient-to-r from-indigo-950 via-slate-900 to-indigo-950 border-b border-slate-800 space-y-1">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xl font-black text-white font-mono">{currentBox.box.code}</span>
                <span className="text-[11px] text-slate-300 font-mono">
                  {currentBox.box.lengthCm}×{currentBox.box.widthCm}×{currentBox.box.heightCm} cm
                </span>
                <span className="text-[10px] text-slate-400 font-semibold bg-slate-800 px-1.5 py-0.5 rounded">
                  Polica A-2
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {currentBox.ppwrCompliant ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                    <CheckCircle2 className="w-3 h-3" /> PASS ({currentBox.emptySpacePct}% void)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-extrabold bg-rose-500/20 text-rose-300 border border-rose-500/30">
                    <AlertTriangle className="w-3 h-3" /> FAIL ({currentBox.emptySpacePct}% void)
                  </span>
                )}
              </div>
            </div>

            {/* Quick 1-line Naive vs Optimized comparison */}
            {packResult?.naiveBaseline && (
              <div className="flex items-center justify-between text-[10px] pt-0.5 border-t border-slate-800/60">
                <span className="text-slate-400">
                  Ljudski: <span className="line-through text-rose-300 font-mono">{packResult.naiveBaseline.box.code}</span> (€{packResult.naiveBaseline.totalCostEur.toFixed(2)})
                </span>
                <span className="text-emerald-400 font-bold font-mono">
                  Ušteda: €{packResult.savings.eurPerOrder.toFixed(2)} (-{packResult.savings.pctSaved}%)
                </span>
              </div>
            )}
          </div>

          {/* 3D Touch Canvas: Fills the available central area dynamically */}
          <div className="relative flex-1 min-h-[200px] w-full bg-slate-950 overflow-hidden">
            <BoxViewer3D
              box={currentBox.box}
              items={currentBox.items}
              visibleStep={visibleStep}
              isExploded={isExploded}
              isWireframe={isWireframe}
              hoveredItemId={hoveredItemId}
              onHoverItem={setHoveredItemId}
              className="w-full h-full min-h-[200px]"
              fov={52}
            />

            {/* Quick Floating Toggles */}
            <div className="absolute top-2.5 right-2.5 z-10 flex flex-col gap-1.5">
              <button
                onClick={() => setIsExploded(prev => !prev)}
                className={`p-2 rounded-xl text-xs font-semibold backdrop-blur border transition-all cursor-pointer ${
                  isExploded
                    ? 'bg-indigo-600 border-indigo-400 text-white'
                    : 'bg-slate-900/80 border-slate-700 text-slate-300'
                }`}
                title="Eksplodirani prikaz"
              >
                <Layers className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Current Step Instruction for Picker */}
          {currentItem && (
            <div className="p-2.5 bg-slate-900 border-t border-slate-800 space-y-1.5 shrink-0">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-indigo-400 uppercase tracking-wider text-[10px]">
                  Korak {visibleStep} od {totalSteps}
                </span>
                <span className="text-slate-400 text-[10px] font-mono">
                  Visina: y={currentItem.y} cm
                </span>
              </div>

              <div className="flex items-center gap-2 p-1.5 rounded-xl bg-slate-950 border border-slate-800">
                <span
                  className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/20"
                  style={{ backgroundColor: currentItem.color }}
                />
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-xs text-white truncate">
                    {currentItem.name}
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono truncate">
                    {currentItem.sku} • {currentItem.dx}×{currentItem.dz}×{currentItem.dy}cm
                  </div>
                </div>
                {currentItem.fragile && (
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    Fragile
                  </span>
                )}
                {currentItem.uprightOnly && (
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-blue-500/20 text-blue-300 border border-blue-500/30">
                    Upright
                  </span>
                )}
              </div>

              {/* Stepper Navigation */}
              <div className="grid grid-cols-2 gap-2 pt-0.5">
                <button
                  onClick={() => setVisibleStep(prev => Math.max(1, prev - 1))}
                  disabled={visibleStep <= 1}
                  className="py-1 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-semibold text-slate-200 transition-colors flex items-center justify-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Prethodni
                </button>
                <button
                  onClick={() => setVisibleStep(prev => Math.min(totalSteps, prev + 1))}
                  disabled={visibleStep >= totalSteps}
                  className="py-1 px-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-bold transition-colors flex items-center justify-center gap-1 shadow-sm cursor-pointer"
                >
                  Sledeći Artikal <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Bottom Complete & Next Scan Buttons (iOS Toolbar Clearance) */}
          <div className="p-3 bg-slate-950 border-t border-slate-800/80 space-y-2 pb-7 sm:pb-3 shrink-0">
            {isOrderSealed ? (
              <div className="space-y-2 animate-in zoom-in-95 duration-200">
                <div className="p-2 rounded-xl bg-emerald-950/80 border border-emerald-500/50 text-center space-y-0.5">
                  <div className="text-xs font-bold text-emerald-300 flex items-center justify-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Paket Spakovan & Zapečaćen!</span>
                  </div>
                  <div className="text-[10px] text-emerald-200/80">
                    Transportna nalepnica je odštampana. Spreman za utovar.
                  </div>
                </div>
                <button
                  onClick={() => {
                    setStage('scan');
                    setIsOrderSealed(false);
                  }}
                  className="w-full py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] text-slate-950 font-black text-xs uppercase tracking-wider shadow-md transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  <span>[BEEP] Skeniraj Sledeću Otpremnicu</span>
                </button>
              </div>
            ) : (
              <div className="space-y-1.5">
                <button
                  onClick={() => {
                    playScannerBeep();
                    setIsOrderSealed(true);
                  }}
                  className="w-full py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] text-white font-bold text-xs shadow-md transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4 text-indigo-200" />
                  <span>✅ Potvrdi: Spakovano po 3D Uputstvu</span>
                </button>
                <button
                  onClick={() => {
                    setStage('scan');
                    setIsOrderSealed(false);
                  }}
                  className="w-full text-center text-[10px] text-slate-400 hover:text-slate-200 py-0.5 cursor-pointer"
                >
                  ← Prekini ili skeniraj novu otpremnicu
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
