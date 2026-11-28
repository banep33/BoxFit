import React, { useState, useEffect, useRef } from 'react';
import { BoxViewer3D } from './BoxViewer3D.js';
import { BoxType, CarrierTariff, DemoPreset, OrderItemInput, PackResponse, PlacedItem, Product } from '@boxfit/shared';
import { fetchCatalog, fetchPresets, packOrderApi } from '../api/client.js';
import { playScannerBeep } from '../utils/beep.js';
import { Html5Qrcode } from 'html5-qrcode';
import { BrandMark, Dim, PpwrBadge, Swatch } from './ui.js';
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

  // Camera State - Default to true so live camera turns on immediately!
  const [isCameraActive, setIsCameraActive] = useState<boolean>(true);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isScanningPhoto, setIsScanningPhoto] = useState<boolean>(false);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const presetsRef = useRef<DemoPreset[]>([]);
  const catalogProductsRef = useRef<Product[]>([]);

  useEffect(() => {
    presetsRef.current = presets;
  }, [presets]);

  useEffect(() => {
    catalogProductsRef.current = catalogProducts;
  }, [catalogProducts]);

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
        catalogProductsRef.current = cat.products;
        presetsRef.current = pres;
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
    let isCancelled = false;

    if (isCameraActive && stage === 'scan') {
      const timer = setTimeout(() => {
        if (isCancelled) return;
        const domEl = document.getElementById('mobile-camera-reader');
        if (!domEl) return;

        try {
          qrScanner = new Html5Qrcode('mobile-camera-reader');
          scannerRef.current = qrScanner;

          qrScanner
            .start(
              { facingMode: 'environment' },
              {
                fps: 15,
                qrbox: { width: 240, height: 240 },
                aspectRatio: 1.0
              },
              (decodedText) => {
                handleCodeScanned(decodedText);
              },
              () => {} // Frame error ignore
            )
            .catch((err) => {
              console.warn('Camera start error:', err);
              setCameraError('Omogućite dozvolu za kameru u browseru, ili koristite brzu simulaciju.');
              setIsCameraActive(false);
            });
        } catch (e) {
          setIsCameraActive(false);
        }
      }, 150);

      return () => {
        isCancelled = true;
        clearTimeout(timer);
        if (qrScanner && qrScanner.isScanning) {
          qrScanner.stop().then(() => qrScanner?.clear()).catch(() => {});
        }
      };
    }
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

  const startLiveCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('iOS Safari ne dozvoljava video strim preko nezaštićene HTTP IP adrese. Koristite dugme "Slikaj QR Kod Kamerom" (otvara native iOS kameru) ili brzu simulaciju ispod.');
      return;
    }

    try {
      // Test and request camera permission prompt directly from browser
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      stream.getTracks().forEach(t => t.stop());
      setIsCameraActive(true);
    } catch (err: any) {
      setCameraError('Pristup kameri je odbijen. Dozvolite kameru u podešavanjima Safarija ili koristite "Slikaj QR Kod Kamerom".');
      setIsCameraActive(false);
    }
  };

  const handleFileScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsScanningPhoto(true);
    setCameraError(null);

    try {
      const html5QrCode = new Html5Qrcode('qr-photo-reader');
      const decodedText = await html5QrCode.scanFile(file, false);
      await html5QrCode.clear();
      await handleCodeScanned(decodedText);
    } catch (err: any) {
      setCameraError('QR kod nije prepoznat na fotografiji. Uperite kameru direktno u QR kod ili iskoristite brzu simulaciju ispod.');
    } finally {
      setIsScanningPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSimulatedScan = (orderId: string, presetId: string) => {
    playScannerBeep();
    if (navigator.vibrate) navigator.vibrate([100, 50, 100]);
    setScanFlash(true);
    setTimeout(() => setScanFlash(false), 300);

    const availablePresets = presetsRef.current.length > 0 ? presetsRef.current : presets;
    const matched = availablePresets.find(p => p.id === presetId);
    const items = matched ? matched.items : (availablePresets[0]?.items || []);
    setCurrentOrderId(orderId);
    setScannedItems(items);
    setStage('manifest');
  };

  const handleCodeScanned = async (codeText: string) => {
    await stopActiveCamera();
    playScannerBeep();
    if (navigator.vibrate) navigator.vibrate([100, 50, 100]);
    setScanFlash(true);
    setTimeout(() => setScanFlash(false), 300);

    // Guaranteed fresh data from refs, never stale closure!
    let currentPresets = presetsRef.current;
    let currentProducts = catalogProductsRef.current;

    if (currentPresets.length === 0 || currentProducts.length === 0) {
      try {
        const [cat, pres] = await Promise.all([fetchCatalog(), fetchPresets()]);
        currentPresets = pres;
        currentProducts = cat.products;
        setPresets(pres);
        setCatalogProducts(cat.products);
        presetsRef.current = pres;
        catalogProductsRef.current = cat.products;
      } catch (e) {}
    }

    let detectedOrderId = `ORD-2026-${Math.floor(1000 + Math.random() * 9000)}`;
    let matchedPreset: DemoPreset | undefined;

    // 1. Check if scanned text contains URL parameters
    if (codeText.includes('orderId=') || codeText.includes('preset=')) {
      try {
        const url = new URL(codeText.startsWith('http') ? codeText : `http://localhost/${codeText}`);
        const oId = url.searchParams.get('orderId');
        const pId = url.searchParams.get('preset');
        if (oId) detectedOrderId = oId;
        if (pId) {
          matchedPreset = currentPresets.find(p => p.id === pId);
        }
      } catch (e) {}
    }

    // 2. Intelligent mapping for demo barcodes / slips
    if (!matchedPreset) {
      if (codeText.includes('9041') || codeText.toLowerCase().includes('tech') || codeText.toLowerCase().includes('bulky')) {
        detectedOrderId = 'ORD-2026-9041';
        matchedPreset = currentPresets.find(p => p.id === 'preset-tech') || currentPresets[1];
      } else if (codeText.includes('0042') || codeText.toLowerCase().includes('ppwr') || codeText.toLowerCase().includes('electro')) {
        detectedOrderId = 'ORD-2026-0042';
        matchedPreset = currentPresets.find(p => p.id === 'preset-ppwr') || currentPresets[0];
      } else {
        matchedPreset = currentPresets.find(
          p => p.id === codeText || p.name.toLowerCase().includes(codeText.toLowerCase())
        );
        if (codeText.startsWith('ORD-')) detectedOrderId = codeText;
      }
    }

    // 3. Fallback: ALWAYS valid database products, never dummy IDs!
    const itemsToPack = matchedPreset?.items || currentPresets[0]?.items || [
      { productId: currentProducts[0]?.id || 'prod-headphones', quantity: 1 },
      { productId: currentProducts[1]?.id || 'prod-bt-speaker', quantity: 1 }
    ];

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

  const STAGES: { id: MobileStage; label: string }[] = [
    { id: 'scan', label: 'Skeniranje' },
    { id: 'manifest', label: 'Provera' },
    { id: 'pack', label: '3D slaganje' }
  ];
  const stageIndex = STAGES.findIndex(s => s.id === stage);

  return (
    <div
      className={`relative h-[100dvh] max-h-[100dvh] w-full max-w-md mx-auto bg-bay text-white overflow-hidden flex flex-col sm:border-x sm:border-bay-line ${
        scanFlash ? 'after:absolute after:inset-0 after:ring-4 after:ring-inset after:ring-ok-500 after:pointer-events-none after:z-50' : ''
      }`}
    >
      {/* Header */}
      <header className="shrink-0 bg-bay-2 border-b border-bay-line px-3 pt-3 pb-2.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandMark className="w-8 h-8" tone="dark" />
            <div className="min-w-0">
              <div className="text-micro text-bay-text">Magacinski skener</div>
              <div className="text-body font-bold condensed tracking-wide truncate">{currentOrderId}</div>
            </div>
          </div>
          {onExitMobileMode && (
            <button onClick={onExitMobileMode} className="bay-btn h-9 shrink-0">
              <Monitor className="w-4 h-4" />
              Desktop
            </button>
          )}
        </div>

        {/* Stage progress */}
        <ol className="grid grid-cols-3 gap-1.5" aria-label="Koraci">
          {STAGES.map((s, i) => {
            const done = i < stageIndex;
            const current = i === stageIndex;
            return (
              <li key={s.id} className="space-y-1">
                <span
                  className={`block h-1 rounded-full transition-colors duration-300 ${
                    done ? 'bg-ok-500' : current ? 'bg-cobalt-400' : 'bg-bay-3'
                  }`}
                />
                <span
                  className={`flex items-center gap-1 text-micro ${current ? 'text-white font-semibold' : done ? 'text-[#6EE7B7]' : 'text-bay-text/70'}`}
                  aria-current={current ? 'step' : undefined}
                >
                  {done ? <Check className="w-3 h-3" /> : <span className="tabular-nums">{i + 1}</span>}
                  {s.label}
                </span>
              </li>
            );
          })}
        </ol>
      </header>

      {/* ── Stage 1: scan ── */}
      {stage === 'scan' && (
        <div className="flex-1 min-h-0 overflow-y-auto scroll-thin-dark p-4 flex flex-col gap-4 animate-fade-in">
          {/* Native camera snapshot input: works on iOS over plain HTTP */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={handleFileScan}
          />
          <div id="qr-photo-reader" className="hidden" />

          <div className="rounded-panel border border-bay-line bg-bay-2 overflow-hidden">
            {isCameraActive ? (
              <div className="p-3 space-y-3">
                <div className="relative">
                  <div id="mobile-camera-reader" className="w-full h-64 rounded-ctl overflow-hidden bg-black" />
                  <span className="pointer-events-none absolute inset-x-6 h-0.5 bg-cobalt-400 shadow-[0_0_12px_2px_rgba(46,91,255,0.6)] animate-scan-line" aria-hidden="true" />
                </div>
                <button onClick={stopActiveCamera} className="bay-btn w-full h-11">
                  <CameraOff className="w-4 h-4 text-[#FDA4AF]" />
                  Isključi kameru
                </button>
              </div>
            ) : (
              <div className="px-5 py-8 text-center">
                {/* viewfinder glyph */}
                <div className="relative w-24 h-24 mx-auto mb-5">
                  {['top-0 left-0 border-t-2 border-l-2', 'top-0 right-0 border-t-2 border-r-2', 'bottom-0 left-0 border-b-2 border-l-2', 'bottom-0 right-0 border-b-2 border-r-2'].map(pos => (
                    <span key={pos} className={`absolute w-6 h-6 ${pos} border-cobalt-400 rounded-[4px]`} />
                  ))}
                  <span className="absolute inset-x-3 h-0.5 bg-cobalt-400/80 animate-scan-line" />
                  <QrCode className="absolute inset-0 m-auto w-9 h-9 text-bay-text" />
                </div>
                <h2 className="text-h2 font-semibold">Skenirajte QR kod ili barkod</h2>
                <p className="text-caption text-bay-text mt-1.5 max-w-[30ch] mx-auto leading-relaxed">
                  Uperite kameru u otpremnicu na ekranu računara ili na paketu. Artikli se učitavaju automatski.
                </p>

                {cameraError && (
                  <div className="mt-4 p-3 rounded-ctl bg-bad-500/10 border border-bad-500/30 text-caption text-[#FDA4AF] text-left flex gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-px" />
                    {cameraError}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setCameraError(null);
                    fileInputRef.current?.click();
                  }}
                  disabled={isScanningPhoto}
                  className="btn btn-primary btn-lg w-full mt-5 h-12"
                >
                  <Camera className="w-5 h-5" />
                  {isScanningPhoto ? 'Skeniram fotografiju…' : 'Slikaj QR kod kamerom'}
                </button>
                <button type="button" onClick={startLiveCamera} className="bay-btn w-full h-11 mt-2">
                  <RefreshCw className="w-4 h-4" />
                  Pokreni kameru uživo
                </button>
              </div>
            )}
          </div>

          {/* One-tap scan simulation (reliable for demos) */}
          <div className="rounded-panel border border-bay-line bg-bay-2 p-3 space-y-2">
            <div className="flex items-center justify-between px-0.5">
              <span className="text-micro font-semibold uppercase tracking-wider text-cobalt-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Simulacija skeniranja
              </span>
              <span className="text-micro text-bay-text">1 klik</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleSimulatedScan('ORD-2026-0042', 'preset-electronics')}
                className="min-h-[64px] p-3 rounded-ctl bg-bay-3 border border-bay-line hover:border-[#34456A] active:scale-[0.98] text-left transition-all cursor-pointer"
              >
                <span className="flex items-center justify-between mb-1">
                  <span className="font-mono text-caption font-semibold text-[#6EE7B7]">#ORD-0042</span>
                  <span className="text-micro font-semibold px-1.5 rounded text-[#6EE7B7]">PASS</span>
                </span>
                <span className="block text-small font-semibold truncate">Standardni paket</span>
              </button>
              <button
                type="button"
                onClick={() => handleSimulatedScan('ORD-2026-9041', 'preset-bulky')}
                className="min-h-[64px] p-3 rounded-ctl bg-bay-3 border border-bay-line hover:border-[#34456A] active:scale-[0.98] text-left transition-all cursor-pointer"
              >
                <span className="flex items-center justify-between mb-1">
                  <span className="font-mono text-caption font-semibold text-[#FDA4AF]">#ORD-9041</span>
                  <span className="text-micro font-semibold px-1.5 rounded text-[#FDA4AF]">FAIL</span>
                </span>
                <span className="block text-small font-semibold truncate">Glomazna roba</span>
              </button>
            </div>
          </div>

          {/* Manual fallback */}
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setShowManualFallback(prev => !prev)}
              aria-expanded={showManualFallback}
              className="w-full h-11 px-3 rounded-ctl text-caption font-semibold text-bay-text hover:text-white flex items-center justify-center gap-2 border border-dashed border-bay-line hover:border-[#34456A] transition-colors cursor-pointer"
            >
              <Keyboard className="w-4 h-4" />
              {showManualFallback ? 'Sakrij ručni unos' : 'Ručni unos (oštećen barkod)'}
            </button>

            {showManualFallback && (
              <div className="space-y-1.5 animate-rise-in">
                {presets.map(pres => (
                  <button
                    key={pres.id}
                    onClick={() => handleSelectDemoPreset(pres)}
                    className="group w-full min-h-[56px] p-3 rounded-ctl bg-bay-2 border border-bay-line hover:border-[#34456A] active:bg-bay-3 text-left transition-colors flex items-center gap-3 cursor-pointer"
                  >
                    <span className="w-9 h-9 rounded-ctl bg-bay-3 text-cobalt-300 flex items-center justify-center shrink-0">
                      <Barcode className="w-4 h-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-small font-semibold truncate">{pres.name}</span>
                      <span className="block text-micro text-bay-text">
                        {pres.items.length} stavki · {pres.badge}
                      </span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-bay-text group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <p className="mt-auto text-center text-micro text-bay-text/60 pb-safe">BoxFit 3D mobilni terminal, radi sa magacinskim skenerima</p>
        </div>
      )}

      {/* ── Stage 2: manifest ── */}
      {stage === 'manifest' && (
        <div className="flex-1 min-h-0 flex flex-col animate-fade-in">
          <div className="flex-1 min-h-0 overflow-y-auto scroll-thin-dark p-4 space-y-4">
            <div className="p-3.5 rounded-panel bg-ok-500/10 border border-ok-500/30 flex items-center gap-3">
              <span className="w-10 h-10 rounded-ctl bg-ok-500/20 text-[#6EE7B7] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-small font-semibold truncate">Otpremnica {currentOrderId}</div>
                <div className="text-caption text-[#6EE7B7] tabular-nums">
                  {totalManifestUnits} kom · {totalManifestWeight.toFixed(2)} kg
                </div>
              </div>
              <button onClick={() => setStage('scan')} className="bay-btn h-9 shrink-0">
                Poništi
              </button>
            </div>

            <div>
              <div className="flex items-center justify-between px-0.5 mb-2">
                <h2 className="text-small font-semibold">Artikli za pakovanje</h2>
                <span className="text-micro text-bay-text tabular-nums">{scannedItems.length} SKU</span>
              </div>
              <ul className="rounded-panel border border-bay-line bg-bay-2 divide-y divide-bay-line overflow-hidden">
                {manifestItemsDetailed.map(({ item, prod }) => {
                  if (!prod) return null;
                  return (
                    <li key={item.productId} className="flex items-center gap-3 px-3 py-3">
                      <Swatch color={prod.color} size={14} />
                      <div className="min-w-0 flex-1">
                        <div className="text-small font-medium truncate">{prod.name}</div>
                        <div className="text-micro text-bay-text">
                          <Dim l={prod.lengthCm} w={prod.widthCm} h={prod.heightCm} /> · {prod.weightKg} kg
                        </div>
                      </div>
                      {prod.fragile && (
                        <span className="chip bg-warn-500/15 text-[#FCD34D] ring-1 ring-inset ring-warn-500/30">Fragile</span>
                      )}
                      <span className="figure text-h2 tabular-nums w-10 text-right">×{item.quantity}</span>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="p-3 rounded-ctl border border-bay-line text-caption text-bay-text flex gap-2.5">
              <ShieldCheck className="w-4 h-4 text-cobalt-300 shrink-0 mt-px" />
              <p>
                <span className="text-white font-semibold">EU PPWR provera ambalaže.</span> Algoritam bira najmanju kutiju koja štiti artikle i drži prazan prostor na najviše 50%.
              </p>
            </div>
          </div>

          <div className="shrink-0 p-4 pt-3 border-t border-bay-line bg-bay-2 space-y-1 pb-safe">
            <button onClick={handleConfirmAndPack} disabled={isPacking} className="btn btn-primary btn-lg w-full h-12">
              <Sparkles className={`w-5 h-5 ${isPacking ? 'animate-pulse' : ''}`} />
              {isPacking ? '3D algoritam računa…' : 'Potvrdi i izaberi kutiju'}
            </button>
            <button onClick={() => setStage('scan')} className="w-full h-10 text-caption text-bay-text hover:text-white cursor-pointer">
              Vrati se na skeniranje
            </button>
          </div>
        </div>
      )}

      {/* ── Stage 3: 3D packing ── */}
      {stage === 'pack' && currentBox && (
        <div className="flex-1 min-h-0 flex flex-col animate-fade-in">
          {/* Carton readout */}
          <div className="shrink-0 px-3 py-2.5 bg-bay-2 border-b border-bay-line space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-baseline gap-2 min-w-0">
                <span className="figure text-[26px] leading-7 text-kraft-300">{currentBox.box.code}</span>
                <Dim l={currentBox.box.lengthCm} w={currentBox.box.widthCm} h={currentBox.box.heightCm} className="text-caption text-bay-text" />
              </div>
              <span className="chip bg-bay-3 text-bay-text shrink-0">Polica A-2</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <PpwrBadge compliant={currentBox.ppwrCompliant} size="sm" dark />
              <span className="text-micro text-bay-text tabular-nums">{currentBox.emptySpacePct}% prazno</span>
            </div>
            {packResult?.naiveBaseline && (
              <div className="flex items-center justify-between text-micro pt-1.5 border-t border-bay-line">
                <span className="text-bay-text">
                  Ručno: <span className="line-through">{packResult.naiveBaseline.box.code}</span> €{packResult.naiveBaseline.totalCostEur.toFixed(2)}
                </span>
                <span className="text-[#6EE7B7] font-semibold tabular-nums">
                  Ušteda €{packResult.savings.eurPerOrder.toFixed(2)} (−{packResult.savings.pctSaved}%)
                </span>
              </div>
            )}
          </div>

          {/* 3D canvas */}
          <div className="relative flex-1 min-h-[200px] w-full">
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
            <button
              onClick={() => setIsExploded(prev => !prev)}
              data-active={isExploded}
              aria-pressed={isExploded}
              className="bay-btn absolute top-2.5 right-2.5 z-10 w-11 h-11 px-0 backdrop-blur bg-bay-2/80"
              title="Eksplodirani prikaz"
              aria-label="Eksplodirani prikaz"
            >
              <Layers className="w-5 h-5" />
            </button>
          </div>

          {/* Current step */}
          {currentItem && (
            <div className="shrink-0 px-3 pt-3 pb-2 bg-bay-2 border-t border-bay-line space-y-2.5">
              <div className="flex items-center justify-between text-micro">
                <span className="font-semibold text-cobalt-300 tabular-nums">
                  Korak {visibleStep} od {totalSteps}
                </span>
                <span className="text-bay-text tabular-nums">Visina y = {currentItem.y} cm</span>
              </div>
              <div className="h-1 rounded-full bg-bay-3 overflow-hidden">
                <div
                  className="h-full bg-cobalt-400 rounded-full transition-[width] duration-300"
                  style={{ width: `${(visibleStep / totalSteps) * 100}%` }}
                />
              </div>
              <div className="flex items-center gap-2.5 p-2.5 rounded-ctl bg-bay border border-bay-line">
                <Swatch color={currentItem.color} size={16} />
                <div className="min-w-0 flex-1">
                  <div className="text-small font-semibold truncate">{currentItem.name}</div>
                  <div className="text-micro text-bay-text truncate">
                    {currentItem.sku} · <Dim l={currentItem.dx} w={currentItem.dz} h={currentItem.dy} />
                  </div>
                </div>
                {currentItem.fragile && (
                  <span className="chip bg-warn-500/15 text-[#FCD34D] ring-1 ring-inset ring-warn-500/30">Fragile</span>
                )}
                {currentItem.uprightOnly && (
                  <span className="chip bg-cobalt-500/15 text-cobalt-200 ring-1 ring-inset ring-cobalt-500/30">Upright</span>
                )}
              </div>
              <div className="grid grid-cols-[1fr_1.4fr] gap-2">
                <button
                  onClick={() => setVisibleStep(prev => Math.max(1, prev - 1))}
                  disabled={visibleStep <= 1}
                  className="bay-btn h-11 text-small"
                >
                  <ChevronLeft className="w-4 h-4" /> Prethodni
                </button>
                <button
                  onClick={() => setVisibleStep(prev => Math.min(totalSteps, prev + 1))}
                  disabled={visibleStep >= totalSteps}
                  className="btn btn-primary h-11"
                >
                  Sledeći artikal <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Complete */}
          <div className="shrink-0 px-3 pt-2 bg-bay-2 pb-safe sm:pb-3">
            {isOrderSealed ? (
              <div className="space-y-2 animate-pop-in">
                <div className="p-2.5 rounded-ctl bg-ok-500/10 border border-ok-500/30 text-center">
                  <div className="text-small font-semibold text-[#6EE7B7] flex items-center justify-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    Paket spakovan i zapečaćen
                  </div>
                  <div className="text-micro text-bay-text mt-0.5">Transportna nalepnica je odštampana. Spreman za utovar.</div>
                </div>
                <button
                  onClick={() => {
                    setStage('scan');
                    setIsOrderSealed(false);
                  }}
                  className="btn btn-ok btn-lg w-full h-12"
                >
                  <Camera className="w-5 h-5" />
                  Skeniraj sledeću otpremnicu
                </button>
              </div>
            ) : (
              <div className="space-y-0.5">
                <button
                  onClick={() => {
                    playScannerBeep();
                    setIsOrderSealed(true);
                  }}
                  className="btn btn-ok btn-lg w-full h-12"
                >
                  <CheckCircle2 className="w-5 h-5" />
                  Potvrdi: spakovano po uputstvu
                </button>
                <button
                  onClick={() => {
                    setStage('scan');
                    setIsOrderSealed(false);
                  }}
                  className="w-full h-9 text-caption text-bay-text hover:text-white cursor-pointer"
                >
                  Prekini i skeniraj novu otpremnicu
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
