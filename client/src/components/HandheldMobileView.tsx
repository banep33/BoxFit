import React, { useState, useEffect, useRef } from 'react';
import { BoxViewer3D } from './BoxViewer3D.js';
import { BoxType, CarrierTariff, DemoPreset, OrderItemInput, PackResponse, PlacedItem, Product } from '@boxfit/shared';
import { fetchCatalog, fetchPresets, packOrderApi, logIdealBox } from '../api/client.js';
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
  ShieldAlert,
  Scale,
  RefreshCw,
  FileText,
  Check,
  QrCode,
  Keyboard,
  MapPin,
  ClipboardList,
  Eye,
  EyeOff,
  CheckSquare
} from 'lucide-react';

interface HandheldMobileViewProps {
  packResponse?: PackResponse | null;
  orderId?: string;
  onScanNextOrder?: () => void;
  onExitMobileMode?: () => void;
}

type MobileStage = 'scan' | 'manifest' | 'pack';

const BOX_SHELVES: Record<string, string> = {
  'BOX-XXS': 'Polica A-0',
  'BOX-XS': 'Polica A-1',
  'BOX-S': 'Polica A-2',
  'BOX-S-CUBE': 'Polica A-3',
  'BOX-FLAT-S': 'Polica B-0',
  'BOX-M': 'Polica B-1',
  'BOX-M-WIDE': 'Polica B-2',
  'BOX-FLAT': 'Polica B-3',
  'BOX-L': 'Polica C-1',
  'BOX-XL': 'Polica C-2',
  'BOX-XXL': 'Polica C-3'
};

function getBoxShelf(boxCode: string): string {
  return BOX_SHELVES[boxCode] || 'Polica A-2';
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

  // 3D & Guidance Controls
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

        if (orderParam || presetParam) {
          const matched = pres.find(p => p.id === presetParam);
          const chosenItems = matched ? matched.items : pres[0]?.items || [];
          if (orderParam) setCurrentOrderId(orderParam);
          if (chosenItems.length > 0) {
            setScannedItems(chosenItems);
            setStage('manifest');
            playScannerBeep();
          }
        }
      } catch (e) {}
    }
    loadData();
  }, []);

  // Optimized Real-Time Camera Scanner with Native BarcodeDetector & Dynamic QR Box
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
              setCameraError('Omogućite dozvolu za kameru u browseru, ili koristite brzu simulaciju.');
              setIsCameraActive(false);
            });
        } catch (e) {
          setIsCameraActive(false);
        }
      }, 100);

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
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      stream.getTracks().forEach(t => t.stop());
      setIsCameraActive(true);
    } catch (err: any) {
      setCameraError('Pristup kameri je odbijen. Dozvolite kameru u podešavanjima ili koristite "Slikaj QR Kod Kamerom".');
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
        matchedPreset = currentPresets.find(p => p.id === 'preset-bulky') || currentPresets.find(p => p.id === 'preset-tech') || currentPresets[1];
      } else if (codeText.includes('0042') || codeText.toLowerCase().includes('ppwr') || codeText.toLowerCase().includes('electro')) {
        detectedOrderId = 'ORD-2026-0042';
        matchedPreset = currentPresets.find(p => p.id === 'preset-electronics') || currentPresets.find(p => p.id === 'preset-ppwr') || currentPresets[0];
      } else {
        matchedPreset = currentPresets.find(
          p => p.id === codeText || p.name.toLowerCase().includes(codeText.toLowerCase())
        );
        if (codeText.startsWith('ORD-')) detectedOrderId = codeText;
      }
    }

    const itemsToPack = matchedPreset?.items || currentPresets[0]?.items || [
      { productId: currentProducts[0]?.id || 'prod-headphones', quantity: 1 },
      { productId: currentProducts[1]?.id || 'prod-bt-speaker', quantity: 1 }
    ];

    setCurrentOrderId(detectedOrderId);
    setScannedItems(itemsToPack);
    setStage('manifest');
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
      setShow3dOptional(false);
      setIsProcurementLogged(false);
      setProcurementLogMsg(null);
      setStage('pack');
    } catch (err: any) {
      alert('Greška pri pakovanju: ' + (err.message || 'Nepoznata greška'));
    } finally {
      setIsPacking(false);
    }
  };

  const currentBox = packResult?.optimized.boxes[0];
  const totalSteps = currentBox?.items.length || 1;
  const currentItem = currentBox?.items.find(it => it.stepOrder === visibleStep);

  // Core Decision Thresholds
  const emptySpacePct = currentBox?.emptySpacePct ?? 0;
  const fillRatePct = Math.max(0, Math.min(100, Math.round(100 - emptySpacePct)));
  const isPpwrViolation = emptySpacePct > 50;
  // Threshold 1: ONLY orders that fill >= 75% show 3D step-by-step guidance
  const isTightFit = fillRatePct >= 75;

  // Rescue candidate & ideal dimensions
  const rescueCand = packResult?.ppwrRescueCandidate;
  const idealBox = rescueCand?.suggestedBox;
  const idealLengthCm = idealBox?.lengthCm ?? (currentBox ? Math.max(14, Math.round(currentBox.box.lengthCm * 0.75)) : 30);
  const idealWidthCm = idealBox?.widthCm ?? (currentBox ? Math.max(12, Math.round(currentBox.box.widthCm * 0.75)) : 22);
  const idealHeightCm = idealBox?.heightCm ?? (currentBox ? Math.max(8, Math.round(currentBox.box.heightCm * 0.75)) : 14);
  const potentialSavingsEur = rescueCand?.projectedSavingsEur ?? 3.50;

  // Auto-record Article 24 procurement incident if emptySpacePct > 50%
  useEffect(() => {
    if (stage === 'pack' && isPpwrViolation && currentBox && !isProcurementLogged) {
      logIdealBox({
        orderId: currentOrderId,
        usedBoxCode: currentBox.box.code,
        voidSpacePct: currentBox.emptySpacePct,
        idealLengthCm,
        idealWidthCm,
        idealHeightCm,
        potentialSavingsEur
      })
        .then(() => {
          setIsProcurementLogged(true);
          setProcurementLogMsg(`Zahtev za novu kutiju (${idealLengthCm}×${idealWidthCm}×${idealHeightCm} cm) zabeležen u bazi nabavke.`);
        })
        .catch(err => {
          console.warn('Procurement log error:', err);
        });
    }
  }, [stage, isPpwrViolation, currentBox, isProcurementLogged, currentOrderId, idealLengthCm, idealWidthCm, idealHeightCm, potentialSavingsEur]);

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
      <div className="bg-slate-900 border-b border-slate-800 p-3 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-indigo-600 flex items-center justify-center text-white shrink-0">
            <Barcode className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-bold tracking-wider uppercase text-indigo-400">
                Warehouse Terminal
              </span>
              <span className="text-xs font-mono font-bold text-white bg-slate-800 px-1.5 py-0.2 rounded border border-slate-700">
                {currentOrderId}
              </span>
            </div>
            <div className="text-[10px] text-slate-400 font-semibold flex items-center gap-1">
              {stage === 'scan' && '📷 Čeka skeniranje otpremnice'}
              {stage === 'manifest' && <span className="text-amber-400">📋 Provera artikala pre slaganja</span>}
              {stage === 'pack' && (
                isPpwrViolation ? (
                  <span className="text-rose-400 font-bold">⚠️ Član 24 Izuzetak</span>
                ) : isTightFit ? (
                  <span className="text-indigo-400 font-bold">🧩 3D Tesno Pakovanje</span>
                ) : (
                  <span className="text-emerald-400 font-bold">⚡ Brzo Pakovanje</span>
                )
              )}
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
          STAGE 1: SCANNER MODE (Camera Viewfinder + Guaranteed Simulator)
          ───────────────────────────────────────────────────────────── */}
      {stage === 'scan' && (
        <div className="flex-1 p-3.5 flex flex-col justify-between space-y-3 animate-in fade-in overflow-y-auto">
          {/* Hidden HTML5 Native Camera Input for 100% Reliable Scanning on any Phone */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={handleFileScan}
          />
          <div id="qr-photo-reader" className="hidden" />

          <div className="space-y-3">
            {/* Camera Viewfinder Box */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 text-center space-y-3 overflow-hidden relative shadow-lg">
              {isCameraActive ? (
                <div className="space-y-3">
                  <div className="relative w-64 h-64 sm:w-72 sm:h-72 mx-auto rounded-2xl overflow-hidden bg-black border-2 border-indigo-500/40 shadow-inner flex items-center justify-center">
                    <div id="mobile-camera-reader" className="w-full h-full" />

                    {/* Prominent Square QR Reticle with 4 Corner Brackets */}
                    <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                      <div className="relative w-48 h-48 border border-emerald-500/40 rounded-2xl flex flex-col justify-between p-1 bg-emerald-500/[0.04]">
                        {/* 4 Corner Accents */}
                        <div className="flex justify-between -mt-1 -mx-1">
                          <div className="w-6 h-6 border-t-4 border-l-4 border-emerald-400 rounded-tl-lg shadow-[0_0_8px_#34d399]" />
                          <div className="w-6 h-6 border-t-4 border-r-4 border-emerald-400 rounded-tr-lg shadow-[0_0_8px_#34d399]" />
                        </div>

                        {/* Center QR Helper Icon */}
                        <div className="flex items-center justify-center">
                          <QrCode className="w-8 h-8 text-emerald-400/30" />
                        </div>

                        <div className="flex justify-between -mb-1 -mx-1">
                          <div className="w-6 h-6 border-b-4 border-l-4 border-emerald-400 rounded-bl-lg shadow-[0_0_8px_#34d399]" />
                          <div className="w-6 h-6 border-b-4 border-r-4 border-emerald-400 rounded-br-lg shadow-[0_0_8px_#34d399]" />
                        </div>

                        {/* Constrained Laser Sweep Line strictly inside square */}
                        <div className="absolute inset-x-2 top-1/2 -translate-y-1/2 h-0.5 bg-gradient-to-r from-transparent via-emerald-400 to-transparent shadow-[0_0_8px_#34d399] animate-pulse" />
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={stopActiveCamera}
                    className="py-2 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs transition-colors flex items-center justify-center gap-1.5 mx-auto cursor-pointer"
                  >
                    <CameraOff className="w-3.5 h-3.5 text-rose-400" />
                    <span>Isključi Video Strim</span>
                  </button>
                </div>
              ) : (
                <div className="py-4 space-y-3">
                  <div className="w-14 h-14 rounded-2xl bg-indigo-600/20 border border-indigo-500/40 text-indigo-400 flex items-center justify-center mx-auto shadow-md">
                    <QrCode className="w-7 h-7 text-indigo-400 animate-pulse" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-white text-sm">
                      Skeniranje QR Otpremnice
                    </h3>
                    <p className="text-[11px] text-slate-400 max-w-xs mx-auto pt-0.5 leading-relaxed">
                      Slikajte QR kod kamerom telefona ili pokrenite direktnu simulaciju.
                    </p>
                  </div>

                  {cameraError && (
                    <div className="p-2.5 rounded-xl bg-rose-950/80 border border-rose-800/80 text-[11px] text-rose-200 text-left leading-relaxed animate-in fade-in">
                      {cameraError}
                    </div>
                  )}

                  {/* Dual Camera Trigger Buttons */}
                  <div className="flex flex-col gap-2 pt-1 max-w-xs mx-auto">
                    <button
                      type="button"
                      onClick={() => {
                        setCameraError(null);
                        fileInputRef.current?.click();
                      }}
                      disabled={isScanningPhoto}
                      className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-indigo-600 hover:from-emerald-400 hover:to-indigo-500 text-white font-black text-xs shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95"
                    >
                      <Camera className="w-4 h-4 text-emerald-200" />
                      <span>{isScanningPhoto ? 'Skeniram fotografiju...' : '📷 Slikaj QR Kod Kamerom'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={startLiveCamera}
                      className="w-full py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-750 text-slate-300 font-semibold text-[11px] border border-slate-700 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <span>🎥 Pokreni Uživo Video Strim</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Instant Scanner Simulator */}
            <div className="space-y-2 p-3 rounded-2xl bg-slate-900/80 border border-slate-800">
              <div className="flex items-center justify-between text-xs font-bold text-slate-400 px-0.5">
                <span className="uppercase tracking-wider text-[10px] text-indigo-400 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                  Simulacija Skeniranja (Za Prezentaciju):
                </span>
                <span className="text-[10px] text-emerald-400 font-mono font-bold">1-Klik</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleSimulatedScan('ORD-2026-0042', 'preset-electronics')}
                  className="p-2.5 rounded-xl bg-slate-950 hover:bg-slate-850 active:scale-95 border border-emerald-500/40 text-left transition-all group cursor-pointer flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-mono text-[11px] font-black text-emerald-400">#ORD-0042</span>
                    <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300">
                      PASS
                    </span>
                  </div>
                  <div className="text-[11px] text-white font-bold truncate">Standardni Paket</div>
                  <div className="text-[9px] text-slate-400">36% void • Brzo pakovanje</div>
                </button>

                <button
                  type="button"
                  onClick={() => handleSimulatedScan('ORD-2026-9041', 'preset-bulky')}
                  className="p-2.5 rounded-xl bg-slate-950 hover:bg-slate-850 active:scale-95 border border-rose-500/40 text-left transition-all group cursor-pointer flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-mono text-[11px] font-black text-rose-400">#ORD-9041</span>
                    <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-rose-500/20 text-rose-300">
                      FAIL
                    </span>
                  </div>
                  <div className="text-[11px] text-white font-bold truncate">Glomazna Roba</div>
                  <div className="text-[9px] text-rose-300">Void &gt; 50% • Član 24 Log</div>
                </button>
              </div>
            </div>

            {/* Additional WMS Manual Fallback */}
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => setShowManualFallback(prev => !prev)}
                className="w-full py-1.5 px-2 rounded-lg text-slate-400 hover:text-slate-200 text-[10px] font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Keyboard className="w-3 h-3 text-slate-500" />
                <span>{showManualFallback ? 'Sakrij ostale artikle' : 'Prikaži ostale magacinske artikle (Ručni unos)'}</span>
              </button>

              {showManualFallback && (
                <div className="space-y-1 animate-in fade-in duration-150">
                  {presets.map(pres => (
                    <button
                      key={pres.id}
                      onClick={() => handleSelectDemoPreset(pres)}
                      className="w-full p-2 rounded-xl bg-slate-900 hover:bg-slate-850 active:bg-slate-800 border border-slate-800 text-left transition-all flex items-center justify-between group cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Barcode className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold text-white truncate">
                            {pres.name}
                          </div>
                          <div className="text-[9px] text-slate-400 font-mono">
                            {pres.items.length} stavki • {pres.badge}
                          </div>
                        </div>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-indigo-400 shrink-0" />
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
                <span>EU PPWR Pametno Pakovanje</span>
              </div>
              <p className="text-[11px] leading-relaxed">
                Algoritam bira najmanju kutiju iz magacina. Za popunjenost ≥75% otvara se 3D vodič, dok se za manje porudžbine daje brzi nalog za kutiju.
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
              <span>{isPacking ? 'Algoritam Računa...' : 'Potvrdi & Pronađi Kutiju'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              onClick={() => setStage('scan')}
              className="w-full text-center text-xs text-slate-500 hover:text-slate-300 py-1 cursor-pointer"
            >
              Vrati se na skeniranje
            </button>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          STAGE 3: DYNAMIC PACKING VIEW
          1. PPWR Violation (>50% void): Best Available Box + Article 24 Audit Log
          2. Tight Fit (>= 75% fill): Full 3D Step-by-Step Packing Puzzle
          3. Fast Pick (< 75% fill & <= 50% void): Fast Box Pick Notice without 3D
          ───────────────────────────────────────────────────────────── */}
      {stage === 'pack' && currentBox && (
        <div className="flex-1 flex flex-col justify-between animate-in fade-in overflow-hidden">
          {/* Top Status Header */}
          <div className="p-2.5 bg-gradient-to-r from-indigo-950 via-slate-900 to-indigo-950 border-b border-slate-800 space-y-1 shrink-0">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xl font-black text-white font-mono">{currentBox.box.code}</span>
                <span className="text-[11px] text-slate-300 font-mono">
                  {currentBox.box.lengthCm}×{currentBox.box.widthCm}×{currentBox.box.heightCm} cm
                </span>
                <span className="text-[10px] text-slate-400 font-semibold bg-slate-800 px-1.5 py-0.5 rounded flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-indigo-400" />
                  {getBoxShelf(currentBox.box.code)}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {isPpwrViolation ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-extrabold bg-rose-500/20 text-rose-300 border border-rose-500/30">
                    <AlertTriangle className="w-3 h-3" /> FAIL ({emptySpacePct}% void)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                    <CheckCircle2 className="w-3 h-3" /> PASS ({fillRatePct}% puno)
                  </span>
                )}
              </div>
            </div>

            {/* Naive vs Optimized comparison */}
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

          {/* ─────────────────────────────────────────────────────────
              CASE 1: PPWR VIOLATION (> 50% Void Space)
              Assign Best Stock Box + Record Ideal Dimensions for Procurement Report
              ───────────────────────────────────────────────────────── */}
          {isPpwrViolation && (
            <div className="flex-1 p-3.5 space-y-3 overflow-y-auto">
              <div className="p-3 rounded-2xl bg-gradient-to-r from-rose-950/80 to-amber-950/40 border border-rose-500/50 space-y-2 shadow-lg">
                <div className="flex items-center gap-2 text-rose-300 font-black text-xs uppercase tracking-wide">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
                  <span>EU PPWR Prekoračenje Praznog Prostora ({emptySpacePct}% &gt; 50%)</span>
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Nijedna standardna kutija iz magacina ne ispunjava normu od ≤50% praznog prostora. Primenjuje se carinski izuzetak po Članu 24.
                </p>
              </div>

              {/* Best Available Box Instruction */}
              <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                  <span>Dodeljena Najbolja Kutija sa Stanja:</span>
                  <span className="text-indigo-400 font-mono">{getBoxShelf(currentBox.box.code)}</span>
                </div>
                <div className="flex items-baseline justify-between">
                  <span className="text-2xl font-black text-amber-400 font-mono">
                    {currentBox.box.code}
                  </span>
                  <span className="text-xs text-slate-300 font-mono">
                    {currentBox.box.lengthCm} × {currentBox.box.widthCm} × {currentBox.box.heightCm} cm
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 flex items-center gap-1.5 pt-1 border-t border-slate-800">
                  <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>Uzmi kutiju sa police <strong>{getBoxShelf(currentBox.box.code)}</strong> i spakuj artikle.</span>
                </div>
              </div>

              {/* Ideal Box Dimension Recommendation & Audit Log Notification */}
              <div className="p-3.5 rounded-2xl bg-indigo-950/70 border border-indigo-500/40 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-extrabold text-indigo-300 uppercase tracking-wider text-[10px] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-indigo-300" />
                    Preporučena Nova Dimenzija za Flotu:
                  </span>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
                    +€{potentialSavingsEur.toFixed(2)}/pkt
                  </span>
                </div>

                <div className="flex items-center justify-between bg-slate-950/60 p-2 rounded-xl border border-indigo-800/50">
                  <span className="font-mono font-black text-base text-white">
                    {idealLengthCm} × {idealWidthCm} × {idealHeightCm} cm
                  </span>
                  <span className="text-[10px] text-indigo-300 font-semibold">
                    Idealna ambalaža
                  </span>
                </div>

                <div className="flex items-center gap-1.5 text-[11px] text-emerald-300 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                  <span>{procurementLogMsg || 'Zabeleženo u centralnom izveštaju za nabavku (Član 24).'}</span>
                </div>
              </div>

              {/* Quick Checklist of Items */}
              <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800 space-y-1.5">
                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                  <ClipboardList className="w-3 h-3 text-slate-400" />
                  <span>Artikli za pakovanje u {currentBox.box.code}:</span>
                </div>
                <div className="space-y-1 text-xs">
                  {currentBox.items.map(it => (
                    <div key={it.instanceId} className="flex items-center justify-between p-1.5 rounded-lg bg-slate-950 border border-slate-800/80">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: it.color }} />
                        <span className="font-bold text-slate-200 truncate">{it.name}</span>
                      </div>
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">
                        {it.dx}×{it.dz}×{it.dy}cm
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Optional 3D View Toggle */}
              <div>
                <button
                  type="button"
                  onClick={() => setShow3dOptional(prev => !prev)}
                  className="w-full py-1.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-850 text-slate-400 hover:text-slate-200 text-[11px] font-semibold border border-slate-800 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {show3dOptional ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>{show3dOptional ? 'Sakrij 3D model' : 'Prikaži 3D model (opciono)'}</span>
                </button>

                {show3dOptional && (
                  <div className="mt-2 h-48 w-full rounded-2xl overflow-hidden bg-slate-950 border border-slate-800">
                    <BoxViewer3D
                      box={currentBox.box}
                      items={currentBox.items}
                      visibleStep={totalSteps}
                      isExploded={false}
                      isWireframe={false}
                      className="w-full h-full"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ─────────────────────────────────────────────────────────
              CASE 2: FAST-PICK MODE (< 75% Fill Rate & <= 50% Void Space)
              Items fit easily! Packer just takes box from shelf, no 3D puzzle needed.
              ───────────────────────────────────────────────────────── */}
          {!isPpwrViolation && !isTightFit && (
            <div className="flex-1 p-3.5 space-y-3.5 overflow-y-auto">
              {/* Fast Pick Badge */}
              <div className="p-3 rounded-2xl bg-gradient-to-r from-emerald-950/80 to-slate-900 border border-emerald-500/40 space-y-1">
                <div className="flex items-center gap-2 text-emerald-300 font-bold text-xs uppercase tracking-wide">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>Brzo Magacinsko Pakovanje</span>
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Popunjenost kutije je <strong>{fillRatePct}%</strong> (ispod 75%). Ambalaža ima dovoljno prostora — nije potrebno 3D navođenje po koracima!
                </p>
              </div>

              {/* Box Pick Card */}
              <div className="p-4 rounded-2xl bg-gradient-to-b from-slate-900 to-slate-950 border-2 border-indigo-500/50 space-y-2.5 shadow-xl text-center">
                <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-400">
                  Preporučena ambalaža za preuzimanje:
                </span>

                <div className="text-3xl font-black text-white font-mono tracking-tight">
                  {currentBox.box.code}
                </div>

                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-600/30 border border-indigo-400/40 text-indigo-200 text-xs font-bold">
                  <MapPin className="w-3.5 h-3.5 text-indigo-300" />
                  <span>Lokacija: {getBoxShelf(currentBox.box.code)}</span>
                </div>

                <div className="text-xs text-slate-400 font-mono pt-1">
                  Dimenzije: {currentBox.box.lengthCm} × {currentBox.box.widthCm} × {currentBox.box.heightCm} cm
                </div>
              </div>

              {/* Items Checklist */}
              <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                  <span>Spakuj sledeće artikle:</span>
                  <span className="text-emerald-400 font-mono font-bold">{currentBox.items.length} kom</span>
                </div>

                <div className="space-y-1.5">
                  {currentBox.items.map(it => (
                    <div
                      key={it.instanceId}
                      className="p-2 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: it.color }} />
                        <div className="min-w-0">
                          <div className="font-bold text-xs text-white truncate">{it.name}</div>
                          <div className="text-[10px] text-slate-400 font-mono truncate">{it.sku}</div>
                        </div>
                      </div>
                      <CheckSquare className="w-4 h-4 text-emerald-400 shrink-0" />
                    </div>
                  ))}
                </div>
              </div>

              {/* Optional 3D View Toggle */}
              <div>
                <button
                  type="button"
                  onClick={() => setShow3dOptional(prev => !prev)}
                  className="w-full py-1.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-850 text-slate-400 hover:text-slate-200 text-[11px] font-semibold border border-slate-800 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {show3dOptional ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>{show3dOptional ? 'Sakrij 3D model' : 'Prikaži 3D model (opciono)'}</span>
                </button>

                {show3dOptional && (
                  <div className="mt-2 h-48 w-full rounded-2xl overflow-hidden bg-slate-950 border border-slate-800">
                    <BoxViewer3D
                      box={currentBox.box}
                      items={currentBox.items}
                      visibleStep={totalSteps}
                      isExploded={false}
                      isWireframe={false}
                      className="w-full h-full"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ─────────────────────────────────────────────────────────
              CASE 3: TIGHT FIT (>= 75% Fill Rate)
              Full 3D Step-by-Step Packing Puzzle Guide
              ───────────────────────────────────────────────────────── */}
          {!isPpwrViolation && isTightFit && (
            <div className="flex-1 flex flex-col justify-between overflow-hidden">
              {/* Tight Fit Notice */}
              <div className="px-3 py-1.5 bg-indigo-900/40 border-b border-indigo-800/40 flex items-center justify-between text-[11px] shrink-0">
                <span className="text-indigo-300 font-bold flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                  Zahtevno slaganje (Popunjenost: {fillRatePct}% ≥ 75%)
                </span>
                <span className="text-indigo-200 font-mono text-[10px]">
                  Prati 3D raspored
                </span>
              </div>

              {/* 3D Touch Canvas */}
              <div className="relative flex-1 min-h-[180px] w-full bg-slate-950 overflow-hidden">
                <BoxViewer3D
                  box={currentBox.box}
                  items={currentBox.items}
                  visibleStep={visibleStep}
                  isExploded={isExploded}
                  isWireframe={isWireframe}
                  hoveredItemId={hoveredItemId}
                  onHoverItem={setHoveredItemId}
                  className="w-full h-full"
                  fov={52}
                />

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
                      Visina slaganja: y={currentItem.y} cm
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
            </div>
          )}

          {/* Bottom Confirmation Bar */}
          <div className="p-3 bg-slate-950 border-t border-slate-800/80 space-y-2 pb-[calc(1.2rem+env(safe-area-inset-bottom,20px))] shrink-0">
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
                  className={`w-full py-2.5 px-3 rounded-xl font-bold text-xs shadow-md transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] ${
                    isPpwrViolation
                      ? 'bg-amber-600 hover:bg-amber-500 text-white'
                      : isTightFit
                      ? 'bg-indigo-600 hover:bg-indigo-500 text-white'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {isPpwrViolation
                      ? `✅ Potvrdi: Spakovano u ${currentBox.box.code} (Član 24 Izuzetak)`
                      : isTightFit
                      ? '✅ Potvrdi: Spakovano po 3D Uputstvu'
                      : `✅ Potvrdi: Brzo Spakovano u ${currentBox.box.code}`}
                  </span>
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
