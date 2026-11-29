import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { DEMO_SCENARIOS, DemoScenario, scenarioUrl } from '../utils/demoScenarios.js';

const QR_SIZE_PX = 220;

const ScenarioCard: React.FC<{ scenario: DemoScenario; origin: string }> = ({ scenario, origin }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const url = scenarioUrl(origin, scenario);

  useEffect(() => {
    if (!canvasRef.current) return;
    QRCode.toCanvas(canvasRef.current, url, {
      width: QR_SIZE_PX,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0b1020', light: '#ffffff' }
    }).catch(() => undefined);
  }, [url]);

  return (
    <article className="panel p-4 flex flex-col items-center gap-3 text-center" data-testid={`testphone-card-${scenario.id}`}>
      <div className="font-mono text-caption font-semibold text-ink-3">#{scenario.orderId}</div>
      <canvas
        ref={canvasRef}
        width={QR_SIZE_PX}
        height={QR_SIZE_PX}
        className="rounded-ctl bg-white"
        role="img"
        aria-label={`QR code for order ${scenario.orderId}`}
      />
      <span className="chip">{scenario.badge}</span>
      <h2 className="text-body font-semibold">{scenario.title}</h2>
      <p className="text-small text-ink-2">{scenario.description}</p>
      <p className="text-caption text-ink-3">Expected: {scenario.expected}</p>
      <a href={url} className="btn btn-secondary btn-sm" target="_blank" rel="noreferrer">
        Open on this device
      </a>
    </article>
  );
};

/** Demo-only page at /testphone: one QR code per mobile terminal scenario. */
export const TestPhonePage: React.FC = () => {
  // A phone cannot reach "localhost", so the LAN address from the server replaces it when available.
  const [origin, setOrigin] = useState(window.location.origin);

  useEffect(() => {
    if (!['localhost', '127.0.0.1'].includes(window.location.hostname)) return;
    fetch('/api/network-info')
      .then(res => (res.ok ? res.json() : null))
      .then(info => {
        if (info?.localIp && info.localIp !== 'localhost') {
          setOrigin(`${window.location.protocol}//${info.localIp}:${window.location.port || info.clientPort}`);
        }
      })
      .catch(() => undefined);
  }, []);

  return (
    <main className="min-h-dvh max-w-6xl mx-auto px-4 py-8 text-ink">
      <header className="mb-6">
        <h1 className="text-h1 font-semibold">Mobile terminal test codes</h1>
        <p className="text-small text-ink-2 mt-1">
          Scan a code with the terminal&apos;s camera (or the phone camera) to load that order. Each code covers one branch of the
          packing flow. Demo use only.
        </p>
        <p className="text-caption text-ink-3 mt-1">
          Codes point to <span className="font-mono">{origin}</span>. The phone and this computer must share a network.
        </p>
      </header>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {DEMO_SCENARIOS.map(scenario => (
          <ScenarioCard key={scenario.id} scenario={scenario} origin={origin} />
        ))}
      </div>
      <p className="mt-6 text-caption">
        <a href="/" className="underline underline-offset-2">Back to BoxFit 3D</a>
      </p>
    </main>
  );
};
