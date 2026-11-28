import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Smartphone, CheckCircle2, AlertTriangle, Printer, ScanLine } from 'lucide-react';
import { Modal } from './ui.js';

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
          dark: scenario === 'pass' ? '#08694A' : '#9C1C30',
          light: '#ffffff'
        }
      });
    }
  }

  const isPass = selectedScenario === 'pass';

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      icon={<Smartphone className="w-4 h-4" />}
      title="Mobile terminal: scan packing slip"
      subtitle="Choose a scenario and scan the QR code with your phone camera."
      footer={
        <>
          <button onClick={() => window.open('/slips.html', '_blank', 'noopener,noreferrer')} data-testid="open-slips" className="btn btn-ghost mr-auto">
            <Printer className="w-4 h-4" />
            Printable packing slips
          </button>
          <button onClick={onClose} className="btn btn-secondary">
            Close
          </button>
          <button
            onClick={() => {
              onClose();
              onSwitchToMobileMode();
            }}
            data-testid="simulate-on-desktop"
            className="btn btn-primary"
          >
            <Smartphone className="w-4 h-4" />
            Simulate on this computer
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="seg w-full" role="tablist">
          <button
            role="tab"
            aria-selected={isPass}
            data-active={isPass}
            onClick={() => setSelectedScenario('pass')}
            data-testid="scenario-pass"
            className="seg-item flex-1 h-9"
          >
            <CheckCircle2 className={`w-4 h-4 ${isPass ? 'text-ok-500' : ''}`} />
            Meets the limit
          </button>
          <button
            role="tab"
            aria-selected={!isPass}
            data-active={!isPass}
            onClick={() => setSelectedScenario('violation')}
            data-testid="scenario-violation"
            className="seg-item flex-1 h-9"
          >
            <AlertTriangle className={`w-4 h-4 ${!isPass ? 'text-bad-500' : ''}`} />
            Over the limit
          </button>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-5 p-4 rounded-panel border border-line bg-paper/50">
          {/* QR with viewfinder corners */}
          <div className="relative p-3 bg-white rounded-ctl shadow-panel shrink-0">
            {['top-0 left-0 border-t-2 border-l-2', 'top-0 right-0 border-t-2 border-r-2', 'bottom-0 left-0 border-b-2 border-l-2', 'bottom-0 right-0 border-b-2 border-r-2'].map(pos => (
              <span
                key={pos}
                className={`absolute w-5 h-5 ${pos} ${isPass ? 'border-ok-500' : 'border-bad-500'} rounded-[3px]`}
                aria-hidden="true"
              />
            ))}
            <canvas ref={canvasRef} className="block rounded-[4px]" />
          </div>

          <div className="min-w-0 flex-1 space-y-3 text-center sm:text-left">
            <div className="space-y-1.5">
              <div className="text-h2 font-bold condensed tracking-wide">{isPass ? 'ORD-2026-0042' : 'ORD-2026-9041'}</div>
              {isPass ? (
                <span className="chip chip-ok !h-auto !whitespace-normal py-0.5 text-left">Standard, BOX-M exists</span>
              ) : (
                <span className="chip chip-bad !h-auto !whitespace-normal py-0.5 text-left">Empty space &gt; 50%, no suitable carton</span>
              )}
            </div>
            <div className="text-caption text-ink-2 leading-relaxed">
              <p className="flex items-start justify-center sm:justify-start gap-1.5 font-semibold text-ink">
                <ScanLine className="w-4 h-4 text-cobalt-500 shrink-0 mt-px" />
                Point your phone camera at the QR code
              </p>
              <p className="mt-1 text-ink-3">
                The phone beeps, shows the item list and, once confirmed, calculates the 3D packing.
              </p>
            </div>
            {activeUrl && (
              <p className="text-micro text-ink-4 [overflow-wrap:anywhere]" title={activeUrl}>
                {activeUrl}
              </p>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
};
