import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Smartphone, X, Sparkles, CheckCircle2, AlertTriangle, Printer, Layers } from 'lucide-react';

interface MobileTerminalModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSwitchToMobileMode: () => void;
  orderId?: string;
  activePresetId?: string | null;
}

export const MobileTerminalModal: React.FC<MobileTerminalModalProps> = ({
  isOpen,
  onClose,
  onSwitchToMobileMode,
  orderId = 'ORD-2026-0042'
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [selectedScenario, setSelectedScenario] = useState<'pass' | 'violation'>('pass');
  const [activeUrl, setActiveUrl] = useState<string>('');
  const [baseNetworkUrl, setBaseNetworkUrl] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;

    async function loadNetworkInfo() {
      try {
        const res = await fetch('/api/network-info');
        const data = await res.json();
        const rawBase = data.fullUrl || `http://${window.location.hostname}:5173`;
        setBaseNetworkUrl(rawBase);
        updateQrCode(rawBase, selectedScenario);
      } catch (e) {
        const fallbackUrl = `http://${window.location.hostname}:5173`;
        setBaseNetworkUrl(fallbackUrl);
        updateQrCode(fallbackUrl, selectedScenario);
      }
    }

    loadNetworkInfo();
  }, [isOpen]);

  useEffect(() => {
    if (baseNetworkUrl) {
      updateQrCode(baseNetworkUrl, selectedScenario);
    }
  }, [selectedScenario, baseNetworkUrl]);

  async function updateQrCode(baseUrl: string, scenario: 'pass' | 'violation') {
    const oId = scenario === 'pass' ? 'ORD-2026-0042' : 'ORD-2026-9041';
    const presetParam = scenario === 'pass' ? 'preset-electronics' : 'preset-bulky';
    const fullUrl = `${baseUrl}/?mobile=1&orderId=${oId}&preset=${presetParam}`;
    setActiveUrl(fullUrl);

    if (canvasRef.current) {
      await QRCode.toCanvas(canvasRef.current, fullUrl, {
        width: 220,
        margin: 2,
        color: {
          dark: scenario === 'pass' ? '#064e3b' : '#881337',
          light: '#ffffff'
        }
      });
    }
  }

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-lg w-full p-6 space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white shadow-sm">
              <Smartphone className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-sm">
                Skeniranje Otpremnice za Mobilni Terminal
              </h3>
              <p className="text-[11px] text-slate-500">
                Izaberite scenario i skenirajte kamerom telefona
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 2 Scenario Tabs (Pass vs Violation) */}
        <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
          <button
            onClick={() => setSelectedScenario('pass')}
            className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              selectedScenario === 'pass'
                ? 'bg-white text-emerald-800 shadow-sm border border-emerald-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>Primer 1: Odgovara (PASS)</span>
          </button>

          <button
            onClick={() => setSelectedScenario('violation')}
            className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              selectedScenario === 'violation'
                ? 'bg-white text-rose-800 shadow-sm border border-rose-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <AlertTriangle className="w-4 h-4 text-rose-600" />
            <span>Primer 2: Prekoračenje (FAIL)</span>
          </button>
        </div>

        {/* Order Details & QR Code */}
        <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 flex flex-col items-center justify-center space-y-3">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-black text-slate-800 bg-white px-2 py-1 rounded border border-slate-200 shadow-sm">
              {selectedScenario === 'pass' ? 'ORD-2026-0042' : 'ORD-2026-9041'}
            </span>
            {selectedScenario === 'pass' ? (
              <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded">
                Standardno (Kutija BOX-M postoji)
              </span>
            ) : (
              <span className="text-[11px] font-bold text-rose-700 bg-rose-100 px-2 py-0.5 rounded">
                Problematično (Prazno &gt; 50%, nema knap kutije)
              </span>
            )}
          </div>

          {/* QR Canvas */}
          <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-md">
            <canvas ref={canvasRef} className="rounded-lg" />
          </div>

          <div className="text-center space-y-1 max-w-sm">
            <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-indigo-700">
              <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
              <span>Uperite kameru telefona u ovaj QR kod</span>
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Telefon će se oglasiti zvučnim signalom <strong className="font-mono text-indigo-600">[BEEP]</strong>,
              prikazati listu artikala, i nakon potvrde izračunati 3D pakovanje.
            </p>
          </div>
        </div>

        {/* Bottom Actions */}
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <button
            onClick={() => {
              window.open('/slips.html', '_blank');
            }}
            className="flex items-center gap-1.5 text-xs text-indigo-700 hover:text-indigo-900 font-semibold py-1.5 px-2.5 rounded-lg hover:bg-indigo-50 transition-colors cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Otvori Otpremnice u novom tabu</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-600 text-xs font-medium hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Zatvori
            </button>
            <button
              onClick={() => {
                onClose();
                onSwitchToMobileMode();
              }}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Simuliraj na Računaru</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
