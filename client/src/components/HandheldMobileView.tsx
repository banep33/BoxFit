import { DEMO_SCENARIOS, scenarioById, scenarioFromText } from '../utils/demoScenarios.js';
import React, { useState, useEffect, useRef } from 'react';
import { BoxViewer3D } from './LazyBoxViewer3D.js';
import { BoxType, CarrierTariff, DemoPreset, OrderItemInput, PackResponse, PlacedItem, Product } from '@boxfit/shared';
import { fetchCatalog, fetchPresets, packOrderApi, logIdealBox, logPpwrException, logShipment } from '../api/client.js';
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
  Keyboard,
  MapPin,
  Eye,
  EyeOff
} from 'lucide-react';

interface HandheldMobileViewProps {
  packResponse?: PackResponse | null;
  orderId?: string;
  onScanNextOrder?: () => void;
  onExitMobileMode?: () => void;
}

type MobileStage = 'scan' | 'manifest' | 'pack';

const BOX_SHELVES: Record<string, string> = {
  'BOX-XXS': 'Shelf A-0',
  'BOX-XS': 'Shelf A-1',
  'BOX-S': 'Shelf A-2',
  'BOX-S-CUBE': 'Shelf A-3',
  'BOX-FLAT-S': 'Shelf B-0',
  'BOX-M': 'Shelf B-1',
  'BOX-M-WIDE': 'Shelf B-2',
  'BOX-FLAT': 'Shelf B-3',
  'BOX-L': 'Shelf C-1',
  'BOX-XL': 'Shelf C-2',
  'BOX-XXL': 'Shelf C-3'
};

function getBoxShelf(boxCode: string): string {
  return BOX_SHELVES[boxCode] || 'Shelf A-2';
}

export const HandheldMobileView: React.FC<HandheldMobileViewProps> = ({
  packResponse: initialPackResponse = null,
  orderId: initialOrderId = 'ORD-2026-0042',
  onScanNextOrder,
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
  const [show3dOptional, setShow3dOptional] = useState<boolean>(false);
  const [isProcurementLogged, setIsProcurementLogged] = useState<boolean>(false);
  const [procurementLogMsg, setProcurementLogMsg] = useState<string | null>(null);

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
        const scenario = scenarioById(params.get('scenario'));

        if (scenario) {
          setCurrentOrderId(scenario.orderId);
          setScannedItems(scenario.items);
          setStage('manifest');
          playScannerBeep();
          return;
        }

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
          qrScanner = new Html5Qrcode('mobile-camera-reader', {
            experimentalFeatures: {
              useBarCodeDetectorIfSupported: true
            },
            verbose: false
          });
          scannerRef.current = qrScanner;

          qrScanner
            .start(
              { facingMode: 'environment' },
              {
                fps: 20
              },
              (decodedText) => {
                handleCodeScanned(decodedText);
              },
              () => {} // Frame error ignore
            )
            .catch((err) => {
              console.warn('Camera start error:', err);
              setCameraError('Allow camera access in your browser, or use the quick simulation.');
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

  // Every return to the scan stage (e.g. "Scan next packing slip") restarts the live camera.
  // If the browser refuses it without a tap, the error state keeps the manual button visible.
  useEffect(() => {
    if (stage === 'scan') {
      setCameraError(null);
      setIsCameraActive(true);
    }
  }, [stage]);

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
      setCameraError('iOS Safari blocks live video over an unsecured HTTP address. Use the "Photograph QR code" button (opens the native iOS camera) or the quick simulation below.');
      return;
    }

    try {
      // Test and request camera permission prompt directly from browser
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      stream.getTracks().forEach(t => t.stop());
      setIsCameraActive(true);
    } catch (err: any) {
      setCameraError('Camera access was denied. Allow the camera in Safari settings or use "Photograph QR code".');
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
      setCameraError('The QR code was not recognized in the photo. Point the camera directly at the QR code or use the quick simulation below.');
    } finally {
      setIsScanningPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSimulatedScan = (orderId: string, presetIdOrItems: string | OrderItemInput[]) => {
    playScannerBeep();
    if (navigator.vibrate) navigator.vibrate([100, 50, 100]);
    setScanFlash(true);
    setTimeout(() => setScanFlash(false), 300);

    let items: OrderItemInput[];
    if (Array.isArray(presetIdOrItems)) {
      items = presetIdOrItems;
    } else {
      const availablePresets = presetsRef.current.length > 0 ? presetsRef.current : presets;
      const matched = availablePresets.find(p => p.id === presetIdOrItems);
      items = matched ? matched.items : (availablePresets[0]?.items || []);
    }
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

    const scenario = scenarioFromText(codeText);
    if (scenario) {
      setCurrentOrderId(scenario.orderId);
      setScannedItems(scenario.items);
      setStage('manifest');
      return;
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
      const firstBox = res.optimized.boxes[0];
      const isTight = firstBox ? 100 - firstBox.emptySpacePct >= 75 && firstBox.emptySpacePct <= 50 : false;
      // A tight fit opens the 3D guide on step 1 so the worker is walked through the packing order.
      setVisibleStep(isTight ? 1 : firstBox?.items.length || 1);
      setIsOrderSealed(false);
      setShow3dOptional(false);
      setIsProcurementLogged(false);
      setProcurementLogMsg(null);
      setStage('pack');
    } catch (err: any) {
      alert('Packing error: ' + (err.message || 'Unknown error'));
    } finally {
      setIsPacking(false);
    }
  };

  const currentBox = packResult?.optimized.boxes[0];

  /** Seals the order and writes the PPWR trail: shipment register entry, plus an Article 24 exception when void > 50%. */
  const confirmPacked = async () => {
    playScannerBeep();
    setIsOrderSealed(true);
    if (!packResult || !currentBox) return;

    const overLimit = currentBox.emptySpacePct > 50;
    const hasFragileItems = currentBox.items.some(it => it.fragile);
    // Only fragile goods justify an Article 24 exception. Any other parcel over the limit is a PPWR violation.
    const isException = overLimit && hasFragileItems;
    const exceptionId = isException ? `PPWR-EXC-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}` : undefined;
    const reason = isException
      ? 'Article 24: fragile goods need protective void space and no standard carton meets the 50% limit.'
      : overLimit
        ? 'No standard carton meets the 50% empty-space limit and the goods are not fragile. A tailored carton was requested.'
        : undefined;

    if (isException && exceptionId) {
      try {
        await logPpwrException({
          id: exceptionId,
          orderId: currentOrderId,
          boxCode: currentBox.box.code,
          voidSpacePct: currentBox.emptySpacePct,
          reason,
          carrierId: selectedCarrierId
        });
      } catch (err) {
        console.warn('PPWR exception log error:', err);
      }
    }
    await logShipment({
      orderId: currentOrderId,
      boxCodes: packResult.optimized.boxes.map(b => b.box.code),
      totalCostEur: packResult.optimized.totalCostEur,
      voidSpacePct: currentBox.emptySpacePct,
      ppwrStatus: isException ? 'EXEMPT_ART24' : packResult.optimized.ppwrCompliant ? 'PASS' : 'VIOLATION',
      exceptionId,
      reason,
      carrierId: selectedCarrierId,
      source: 'mobile',
      cardboardSavedKg: packResult.savings.cardboardSavedKg
    });
  };

  const totalSteps = currentBox?.items.length || 1;
  const currentItem = currentBox?.items.find(it => it.stepOrder === visibleStep);

  // Core Decision Thresholds
  const emptySpacePct = currentBox?.emptySpacePct ?? 0;
  const fillRatePct = Math.max(0, Math.min(100, Math.round(100 - emptySpacePct)));
  const isPpwrViolation = emptySpacePct > 50;
  const isTightFit = fillRatePct >= 75;

  const rescueCand = packResult?.ppwrRescueCandidate;
  const idealBox = rescueCand?.suggestedBox;
  const idealLengthCm = idealBox?.lengthCm ?? (currentBox ? Math.max(14, Math.round(currentBox.box.lengthCm * 0.75)) : 30);
  const idealWidthCm = idealBox?.widthCm ?? (currentBox ? Math.max(12, Math.round(currentBox.box.widthCm * 0.75)) : 22);
  const idealHeightCm = idealBox?.heightCm ?? (currentBox ? Math.max(8, Math.round(currentBox.box.heightCm * 0.75)) : 14);
  const potentialSavingsEur = rescueCand?.projectedSavingsEur ?? 3.5;

  const hasFragileItems = currentBox?.items.some(it => it.fragile) ?? false;
  const [isRequestingBox, setIsRequestingBox] = useState<boolean>(false);

  /** Sends the tailored-carton request to procurement. Never automatic: the worker taps the button. */
  const handleRequestIdealBox = async () => {
    if (!currentBox || isProcurementLogged || isRequestingBox) return;
    setIsRequestingBox(true);
    playScannerBeep();
    try {
      await logIdealBox({
        orderId: currentOrderId,
        usedBoxCode: currentBox.box.code,
        voidSpacePct: currentBox.emptySpacePct,
        idealLengthCm,
        idealWidthCm,
        idealHeightCm,
        potentialSavingsEur
      });
      setIsProcurementLogged(true);
      setProcurementLogMsg(`Request for a ${idealLengthCm}×${idealWidthCm}×${idealHeightCm} cm carton sent to procurement.`);
    } catch (err) {
      console.warn('Procurement log error:', err);
      setProcurementLogMsg('The request could not be sent. Try again.');
    } finally {
      setIsRequestingBox(false);
    }
  };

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
    { id: 'scan', label: 'Scan' },
    { id: 'manifest', label: 'Review' },
    { id: 'pack', label: '3D layout' }
  ];
  const stageIndex = STAGES.findIndex(s => s.id === stage);

  return (
    <div
      className={`relative h-[100dvh] max-h-[100dvh] w-full max-w-md mx-auto bg-bay text-white overflow-hidden flex flex-col sm:border-x sm:border-bay-line ${
        scanFlash ? 'after:absolute after:inset-0 after:ring-4 after:ring-inset after:ring-ok-500 after:pointer-events-none after:z-50' : ''
      }`}
    >
      {/* Header */}
      <header className="shrink-0 bg-bay-2 border-b border-bay-line px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandMark className="w-8 h-8" tone="dark" />
            <div className="min-w-0">
              <div className="text-micro text-bay-text">Warehouse scanner</div>
              <div className="text-body font-bold condensed tracking-wide truncate">{currentOrderId}</div>
            </div>
          </div>
          {onExitMobileMode && (
            <button onClick={onExitMobileMode} data-testid="handheld-exit" className="bay-btn h-9 shrink-0">
              <Monitor className="w-4 h-4" />
              Desktop
            </button>
          )}
        </div>

        {/* Stage progress */}
        <ol className="grid grid-cols-3 gap-1.5" aria-label="Steps">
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
                  Turn camera off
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
                <h2 className="text-h2 font-semibold">Scan a QR code or barcode</h2>
                <p className="text-caption text-bay-text mt-1.5 max-w-[30ch] mx-auto leading-relaxed">
                  Point the camera at the packing slip on a screen or on the parcel. Items load automatically.
                </p>

                {cameraError && (
                  <div className="mt-4 p-3 rounded-ctl bg-bad-500/10 border border-bad-500/30 text-caption text-[#FDA4AF] text-left flex gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-px" />
                    {cameraError}
                  </div>
                )}

                <button
                  type="button"
                  onClick={startLiveCamera}
                  data-testid="handheld-start-live-camera"
                  className="btn btn-primary btn-lg w-full mt-5 h-12"
                >
                  <RefreshCw className="w-5 h-5" />
                  Start live camera
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCameraError(null);
                    fileInputRef.current?.click();
                  }}
                  disabled={isScanningPhoto}
                  className="bay-btn w-full h-11 mt-2"
                >
                  <Camera className="w-4 h-4" />
                  {isScanningPhoto ? 'Scanning photo…' : 'Photograph QR code'}
                </button>
              </div>
            )}
          </div>

          {/* One-tap scan simulation (reliable for demos) */}
          <div className="rounded-panel border border-bay-line bg-bay-2 p-3 space-y-2">
            <div className="flex items-center justify-between px-0.5">
              <span className="text-micro font-semibold uppercase tracking-wider text-cobalt-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Scan simulation
              </span>
              <span className="text-micro text-bay-text">1 click</span>
            </div>
            <div className="grid grid-cols-1 gap-2">
              {DEMO_SCENARIOS.map(scenario => (
                <button
                  key={scenario.id}
                  type="button"
                  onClick={() => handleSimulatedScan(scenario.orderId, scenario.items)}
                  data-testid={`handheld-scenario-${scenario.id}`}
                  className="p-2.5 rounded-ctl bg-bay-3 border border-bay-line hover:border-[#34456A] active:scale-[0.98] text-left transition-all cursor-pointer flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2">
                      <span className="font-mono text-caption font-semibold text-cobalt-300">#{scenario.orderId.replace('ORD-2026-', 'ORD-')}</span>
                      <span className="text-micro font-semibold text-cobalt-200">{scenario.badge}</span>
                    </div>
                    <span className="block text-small font-semibold truncate">{scenario.title}</span>
                  </div>
                  <ChevronRight className="w-4 h-4 text-bay-text shrink-0" />
                </button>
              ))}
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
              {showManualFallback ? 'Hide manual entry' : 'Manual entry (damaged barcode)'}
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
                        {pres.items.length} items · {pres.badge}
                      </span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-bay-text group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <p className="mt-auto text-center text-micro text-bay-text/60 pb-safe">BoxFit 3D mobile terminal, works with warehouse scanners</p>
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
                <div className="text-small font-semibold truncate">Packing slip {currentOrderId}</div>
                <div className="text-caption text-[#6EE7B7] tabular-nums">
                  {totalManifestUnits} pcs · {totalManifestWeight.toFixed(2)} kg
                </div>
              </div>
              <button onClick={() => setStage('scan')} className="bay-btn h-9 shrink-0">
                Cancel
              </button>
            </div>

            <div>
              <div className="flex items-center justify-between px-0.5 mb-2">
                <h2 className="text-small font-semibold">Items to pack</h2>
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
                <span className="text-white font-semibold">EU PPWR packaging check.</span> The algorithm picks the smallest carton that protects the items and keeps empty space at 50% or less.
              </p>
            </div>
          </div>

          <div className="shrink-0 p-4 pt-3 border-t border-bay-line bg-bay-2 space-y-1 pb-safe">
            <button onClick={handleConfirmAndPack} disabled={isPacking} data-testid="handheld-confirm-manifest" className="btn btn-primary btn-lg w-full h-12">
              <Sparkles className={`w-5 h-5 ${isPacking ? 'animate-pulse' : ''}`} />
              {isPacking ? 'Calculating 3D layout…' : 'Confirm and choose carton'}
            </button>
            <button onClick={() => setStage('scan')} className="w-full h-10 text-caption text-bay-text hover:text-white cursor-pointer">
              Back to scanning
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
              <span className="chip bg-bay-3 text-bay-text shrink-0">
                <MapPin className="w-3 h-3 text-cobalt-300" />
                {getBoxShelf(currentBox.box.code)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <PpwrBadge compliant={currentBox.ppwrCompliant} size="sm" dark />
              <span className="text-micro text-bay-text tabular-nums">{currentBox.emptySpacePct}% empty</span>
            </div>
            {packResult?.naiveBaseline && (
              <div className="flex items-center justify-between text-micro pt-1.5 border-t border-bay-line">
                <span className="text-bay-text">
                  Manual: <span className="line-through">{packResult.naiveBaseline.box.code}</span> €{packResult.naiveBaseline.totalCostEur.toFixed(2)}
                </span>
                <span className="text-[#6EE7B7] font-semibold tabular-nums">
                  Saved €{packResult.savings.eurPerOrder.toFixed(2)} (−{packResult.savings.pctSaved}%)
                </span>
              </div>
            )}
          </div>

          {/* CASE 1: >50% void. Fragile goods get an Article 24 exception, everything else is a PPWR fail. */}
          {isPpwrViolation && (
            <div className="flex-1 min-h-0 overflow-y-auto scroll-thin-dark p-3.5 space-y-3" data-testid="handheld-case-violation">
              {hasFragileItems ? (
                <div className="p-3 rounded-panel bg-warn-500/15 border border-warn-500/40 space-y-1">
                  <div className="flex items-center gap-2 text-[#FCD34D] font-bold text-caption uppercase tracking-wide">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Article 24 exception ({emptySpacePct}% empty)</span>
                  </div>
                  <p className="text-micro text-bay-text leading-relaxed">
                    This parcel holds fragile goods that need protective space, so the over-limit packing is allowed and logged as an exception. Pack it in <strong>{currentBox.box.code}</strong>, {getBoxShelf(currentBox.box.code)}.
                  </p>
                </div>
              ) : (
                <div className="p-3 rounded-panel bg-bad-500/15 border border-bad-500/40 space-y-1" data-testid="handheld-ppwr-fail">
                  <div className="flex items-center gap-2 text-[#FDA4AF] font-bold text-caption uppercase tracking-wide">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>PPWR fail ({emptySpacePct}% empty, limit 50%)</span>
                  </div>
                  <p className="text-micro text-bay-text leading-relaxed">
                    Nothing fragile is inside and no carton on the shelf fits well, so this parcel counts as a <strong>violation in the audit</strong>. Pack it in <strong>{currentBox.box.code}</strong>, {getBoxShelf(currentBox.box.code)}, and request the right carton below.
                  </p>
                </div>
              )}

              {rescueCand && (
                <div className="rounded-panel border border-cobalt-400/40 bg-cobalt-500/10 overflow-hidden" data-testid="handheld-money-lost">
                  <div className="px-3 pt-3 space-y-1">
                    <div className="text-micro font-bold text-cobalt-200 uppercase tracking-wide">What this parcel costs</div>
                    <div className="grid grid-cols-2 gap-2 text-caption">
                      <div className="rounded-ctl bg-bay-3 p-2">
                        <div className="text-micro text-bay-text">Now ({currentBox.box.code})</div>
                        <div className="font-mono font-bold text-white tabular-nums">€{packResult!.optimized.totalCostEur.toFixed(2)}</div>
                      </div>
                      <div className="rounded-ctl bg-bay-3 p-2">
                        <div className="text-micro text-bay-text">Ideal carton</div>
                        <div className="font-mono font-bold text-[#6EE7B7] tabular-nums">€{rescueCand.projectedTotalCostEur.toFixed(2)}</div>
                      </div>
                    </div>
                  </div>
                  <div className="px-3 py-2.5 text-micro text-bay-text space-y-0.5">
                    <div>
                      Lost on this parcel: <strong className="text-[#FDA4AF] tabular-nums">€{potentialSavingsEur.toFixed(2)}</strong>, with{' '}
                      {Math.round((currentBox.boxVolumeCm3 - currentBox.itemsVolumeCm3) / 1000)} L of air shipped.
                    </div>
                    <div>
                      At 3,000 similar parcels a month: <strong className="text-[#FDA4AF] tabular-nums">€{Math.round(potentialSavingsEur * 3000).toLocaleString('en-US')}</strong>.
                    </div>
                  </div>
                </div>
              )}

              {rescueCand && (
                <div className="p-3 rounded-panel bg-bay-2 border border-bay-line space-y-2">
                  <div className="flex items-center justify-between text-micro">
                    <span className="font-bold text-cobalt-200 uppercase">Ideal carton for this order</span>
                    <span className="text-bay-text tabular-nums">{rescueCand.emptySpacePct}% empty</span>
                  </div>
                  <div className="font-mono font-bold text-h2 text-white">
                    {idealLengthCm} × {idealWidthCm} × {idealHeightCm} cm
                  </div>
                  {isProcurementLogged ? (
                    <div className="flex items-center gap-1.5 text-caption text-[#6EE7B7]" data-testid="handheld-request-sent">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{procurementLogMsg}</span>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleRequestIdealBox()}
                        disabled={isRequestingBox}
                        data-testid="handheld-request-box"
                        className="btn btn-primary w-full h-11"
                      >
                        <FileText className="w-4 h-4" />
                        {isRequestingBox ? 'Sending…' : 'Request this carton'}
                      </button>
                      {procurementLogMsg && <p className="text-micro text-[#FDA4AF]">{procurementLogMsg}</p>}
                    </>
                  )}
                </div>
              )}

              <ul className="rounded-panel border border-bay-line bg-bay-2 divide-y divide-bay-line overflow-hidden">
                {currentBox.items.map(it => (
                  <li key={it.instanceId} className="flex items-center justify-between gap-2 px-3 py-2 text-caption">
                    <div className="flex items-center gap-2 min-w-0">
                      <Swatch color={it.color} size={12} />
                      <span className="truncate font-medium text-white">{it.name}</span>
                      {it.fragile && <span className="chip shrink-0">Fragile</span>}
                    </div>
                    <Dim l={it.dx} w={it.dz} h={it.dy} className="text-micro text-bay-text shrink-0" />
                  </li>
                ))}
              </ul>

              <button
                type="button"
                onClick={() => setShow3dOptional(prev => !prev)}
                className="bay-btn w-full h-9 text-caption"
              >
                {show3dOptional ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                {show3dOptional ? 'Hide 3D model' : 'Show 3D model (optional)'}
              </button>
              {show3dOptional && (
                <div className="h-48 w-full rounded-panel overflow-hidden border border-bay-line">
                  <BoxViewer3D box={currentBox.box} items={currentBox.items} visibleStep={totalSteps} isExploded={false} isWireframe={false} className="w-full h-full" />
                </div>
              )}
            </div>
          )}

          {/* CASE 2: 51-75% full. Only the shelf location matters, so it is the biggest thing on screen. */}
          {!isPpwrViolation && !isTightFit && (
            <div className="flex-1 min-h-0 overflow-y-auto scroll-thin-dark p-3.5 space-y-3" data-testid="handheld-case-location">
              <div className="rounded-panel border-2 border-ok-500/60 bg-ok-500/10 p-4 text-center space-y-1">
                <div className="flex items-center justify-center gap-1.5 text-micro font-bold uppercase tracking-wider text-[#6EE7B7]">
                  <MapPin className="w-4 h-4" />
                  Take the carton from shelf
                </div>
                <div className="font-mono font-black text-[64px] leading-none text-white tracking-tight" data-testid="handheld-shelf-code">
                  {getBoxShelf(currentBox.box.code).replace('Shelf ', '')}
                </div>
                <div className="text-body font-semibold text-white">{currentBox.box.code}</div>
                <Dim l={currentBox.box.lengthCm} w={currentBox.box.widthCm} h={currentBox.box.heightCm} className="text-caption text-bay-text" />
                <div className="text-micro text-bay-text pt-1">{fillRatePct}% full. No 3D guide needed, just put the items in.</div>
              </div>

              <ul className="rounded-panel border border-bay-line bg-bay-2 divide-y divide-bay-line overflow-hidden">
                {currentBox.items.map(it => (
                  <li key={it.instanceId} className="flex items-center justify-between gap-2 px-3 py-2.5 text-caption">
                    <div className="flex items-center gap-2 min-w-0">
                      <Swatch color={it.color} size={12} />
                      <span className="truncate font-medium text-white">{it.name}</span>
                    </div>
                    <Check className="w-4 h-4 text-[#6EE7B7] shrink-0" />
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* CASE 3: TIGHT FIT (>=75% fill): Full 3D Canvas & Stepper */}
          {!isPpwrViolation && isTightFit && (
            <>
          {/* 3D canvas */}
          <div className="relative flex-1 min-h-[300px] w-full">
            <BoxViewer3D
              box={currentBox.box}
              items={currentBox.items}
              visibleStep={visibleStep}
              isExploded={isExploded}
              isWireframe={isWireframe}
              hoveredItemId={hoveredItemId}
              onHoverItem={setHoveredItemId}
              className="w-full h-full min-h-[300px]"
              fov={52}
              zoom={0.8}
            />
            <button
              onClick={() => setIsExploded(prev => !prev)}
              data-active={isExploded}
              aria-pressed={isExploded}
              className="bay-btn absolute top-2.5 right-2.5 z-10 w-11 h-11 px-0 backdrop-blur bg-bay-2/80"
              title="Exploded view"
              aria-label="Exploded view"
            >
              <Layers className="w-5 h-5" />
            </button>
          </div>

          {/* Current step */}
          {currentItem && (
            <div className="shrink-0 px-3 pt-3 pb-2 bg-bay-2 border-t border-bay-line space-y-2.5">
              <div className="flex items-center justify-between text-micro">
                <span className="font-semibold text-cobalt-300 tabular-nums">
                  Step {visibleStep} of {totalSteps}
                </span>
                <span className="text-bay-text tabular-nums">Height y = {currentItem.y} cm</span>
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
                  <ChevronLeft className="w-4 h-4" /> Previous
                </button>
                <button
                  onClick={() => setVisibleStep(prev => Math.min(totalSteps, prev + 1))}
                  disabled={visibleStep >= totalSteps}
                  className="btn btn-primary h-11"
                >
                  Next item <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
            </>
          )}

          {/* Complete */}
          <div className="shrink-0 px-3 pt-2 bg-bay-2 pb-safe sm:pb-3">
            {isOrderSealed ? (
              <div className="space-y-2 animate-pop-in">
                <div className="p-2.5 rounded-ctl bg-ok-500/10 border border-ok-500/30 text-center">
                  <div className="text-small font-semibold text-[#6EE7B7] flex items-center justify-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    Parcel packed and sealed
                  </div>
                  <div className="text-micro text-bay-text mt-0.5">Shipping label printed. Ready for loading.</div>
                </div>
                <button
                  onClick={() => {
                    setStage('scan');
                    setIsOrderSealed(false);
                  }}
                  data-testid="handheld-scan-next"
                  className="btn btn-ok btn-lg w-full h-12"
                >
                  <Camera className="w-5 h-5" />
                  Scan next packing slip
                </button>
              </div>
            ) : (
              <div className="space-y-0.5">
                <button
                  onClick={() => void confirmPacked()}
                  data-testid="handheld-confirm-packed"
                  className="btn btn-ok btn-lg w-full h-12"
                >
                  <CheckCircle2 className="w-5 h-5" />
                  Confirm: packed as instructed
                </button>
                <button
                  onClick={() => {
                    setStage('scan');
                    setIsOrderSealed(false);
                  }}
                  className="w-full h-9 text-caption text-bay-text hover:text-white cursor-pointer"
                >
                  Cancel and scan a new packing slip
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
