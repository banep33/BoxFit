import React, { useState, useEffect, useRef } from 'react';
import { useLoadingPhase } from '../utils/loadingPhase.js';
import {
  BatchAuditResponse,
  CarrierTariff,
  OrderItemInput
} from '@boxfit/shared';
import {
  fetchCatalog,
  runBatchAudit,
  createBox,
  fetchProcurementLogs,
  resolveProcurementLogs,
  ProcurementLogItem
} from '../api/client.js';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer
} from 'recharts';
import {
  TrendingDown,
  ShieldCheck,
  FileText,
  ShieldAlert,
  Package,
  Sparkles,
  UploadCloud,
  FileSpreadsheet,
  Download,
  PlusCircle,
  Eye,
  CheckCircle,
  Truck,
  ArrowRight,
  RefreshCw,
  Search,
  Boxes,
  ClipboardList
} from 'lucide-react';
import { EmptyState, IsoCarton, VoidGauge } from '../components/ui.js';

interface FleetAuditPageProps {
  onInspectOrder: (items: OrderItemInput[], carrierId: string, orderId?: string) => void;
}

export const FleetAuditPage: React.FC<FleetAuditPageProps> = ({ onInspectOrder }) => {
  const [carriers, setCarriers] = useState<CarrierTariff[]>([]);
  const [selectedCarrierId, setSelectedCarrierId] = useState<string>('eu-express');
  const [auditData, setAuditData] = useState<BatchAuditResponse | null>(null);

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const { phase: loadingPhase, elapsedSeconds } = useLoadingPhase(isLoading);
  const [isAddingBox, setIsAddingBox] = useState<boolean>(false);
  const [boxAddedMessage, setBoxAddedMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState<string>('');
  const [filterPpwrOnly, setFilterPpwrOnly] = useState<boolean>(false);
  const [procurementLogs, setProcurementLogs] = useState<ProcurementLogItem[]>([]);
  const [isLoadingLogs, setIsLoadingLogs] = useState<boolean>(false);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);

  const loadProcurementLogs = async () => {
    try {
      setIsLoadingLogs(true);
      const logs = await fetchProcurementLogs();
      setProcurementLogs(logs);
    } catch (e) {
      console.warn('Failed to load procurement logs:', e);
    } finally {
      setIsLoadingLogs(false);
    }
  };

  const auditAbortRef = useRef<AbortController | null>(null);

  // The newest audit wins: starting one cancels the previous, so a slow demo audit can never
  // overwrite the result of a CSV the user uploaded after it.
  const runLatestAudit = async (carrierId: string, file?: File): Promise<boolean> => {
    auditAbortRef.current?.abort();
    const controller = new AbortController();
    auditAbortRef.current = controller;
    try {
      setIsLoading(true);
      setError(null);
      setAuditData(await runBatchAudit(carrierId, file, controller.signal));
      return true;
    } catch (err: unknown) {
      if (!controller.signal.aborted) {
        setError(err instanceof Error ? err.message : 'Audit execution failed');
      }
      return false;
    } finally {
      if (auditAbortRef.current === controller) setIsLoading(false);
    }
  };

  // Load initial carriers and run demo audit on mount
  useEffect(() => {
    async function init() {
      try {
        setIsLoading(true);
        const [cat, logs] = await Promise.all([
          fetchCatalog(),
          fetchProcurementLogs().catch(() => [])
        ]);
        setCarriers(cat.carriers);
        setProcurementLogs(logs);
        const initialCarrier = cat.carriers[0]?.id || 'eu-express';
        setSelectedCarrierId(initialCarrier);
        // Skip the demo audit when the user already started one while the catalog was loading.
        if (auditAbortRef.current === null) await runLatestAudit(initialCarrier);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to load fleet audit');
      } finally {
        if (auditAbortRef.current === null) setIsLoading(false);
      }
    }
    init();
    return () => auditAbortRef.current?.abort();
  }, []);

  const handleRunAudit = async (carrierId: string, fileOverride?: File | null, forceDemo?: boolean) => {
    const activeFile = forceDemo ? null : fileOverride !== undefined ? fileOverride : uploadedFile;
    if (forceDemo) {
      setUploadedFile(null);
    } else if (fileOverride) {
      setUploadedFile(fileOverride);
    }
    if (await runLatestAudit(carrierId, activeFile || undefined)) setBoxAddedMessage(null);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setUploadedFile(file);
      handleRunAudit(selectedCarrierId, file);
    }
    e.target.value = '';
  };

  const handleAddProcurementBox = async (log: ProcurementLogItem) => {
    try {
      setIsAddingBox(true);
      const boxCode = `BOX-${log.idealLengthCm}X${log.idealWidthCm}X${log.idealHeightCm}`;
      const surfaceAreaCm2 = 2 * (log.idealLengthCm * log.idealWidthCm + log.idealLengthCm * log.idealHeightCm + log.idealWidthCm * log.idealHeightCm);
      const boxCostEur = Number(Math.max(0.35, surfaceAreaCm2 * 0.000215).toFixed(2));
      const cardboardWeightKg = Number(Math.max(0.12, surfaceAreaCm2 * 0.000082).toFixed(2));

      await createBox({
        code: boxCode,
        name: `Carton ${log.idealLengthCm}×${log.idealWidthCm}×${log.idealHeightCm} cm`,
        lengthCm: log.idealLengthCm,
        widthCm: log.idealWidthCm,
        heightCm: log.idealHeightCm,
        maxWeightKg: 15,
        boxCostEur,
        cardboardWeightKg,
        active: true
      });
      await resolveProcurementLogs(log.idealLengthCm, log.idealWidthCm, log.idealHeightCm);
      setBoxAddedMessage(`Carton "${boxCode}" added to the active catalog (${log.requestCount}× logged request)!`);
      await handleRunAudit(selectedCarrierId, uploadedFile);
      await loadProcurementLogs();
    } catch (err: any) {
      setError(err.message || 'Failed to add carton');
    } finally {
      setIsAddingBox(false);
    }
  };

  const handleAddRecommendedBox = async (index = 0) => {
    const rec = auditData?.fleetOptimization.recommendations[index];
    if (!rec) return;
    try {
      setIsAddingBox(true);
      await createBox({
        code: rec.suggestedBox.code,
        name: rec.suggestedBox.name,
        lengthCm: rec.suggestedBox.lengthCm,
        widthCm: rec.suggestedBox.widthCm,
        heightCm: rec.suggestedBox.heightCm,
        maxWeightKg: rec.suggestedBox.maxWeightKg,
        boxCostEur: rec.suggestedBox.boxCostEur,
        cardboardWeightKg: rec.suggestedBox.cardboardWeightKg,
        active: true
      });
      setBoxAddedMessage(`Successfully added "${rec.suggestedBox.name}" to catalog!`);
      await handleRunAudit(selectedCarrierId, uploadedFile);
    } catch (err: any) {
      setError(err.message || 'Failed to add recommended box');
    } finally {
      setIsAddingBox(false);
    }
  };

  // Recharts Data 1: Cost Comparison
  const costChartData = auditData ? [
    {
      name: 'Batch Total Cost (€)',
      'Today (Manual)': auditData.currentCatalogSummary.naiveTotalCostEur,
      'BoxFit 3D (Current)': auditData.currentCatalogSummary.optimizedTotalCostEur,
      'With Recommended Box': auditData.fleetOptimization.withRecommendedTotalCostEur
    }
  ] : [];

  // Recharts Data 2: Void Space Distribution
  const voidChartData = auditData ? auditData.voidDistribution.map(b => ({
    name: b.bucket,
    'Manual': b.naiveCount,
    'BoxFit Current': b.optimizedCount,
    'With Recommended': b.recommendedCount
  })) : [];

  // Filter orders table
  const filteredOrders = (auditData?.orders || []).filter(ord => {
    const matchesSearch =
      ord.orderId.toLowerCase().includes(searchTerm.toLowerCase()) ||
      ord.naiveBoxName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      ord.optimizedBoxNames.some(b => b.toLowerCase().includes(searchTerm.toLowerCase()));

    if (filterPpwrOnly) {
      return matchesSearch && !ord.ppwrBefore;
    }
    return matchesSearch;
  });

  const rec = auditData?.fleetOptimization.recommendations[0];
  const axisTick = { fontSize: 11, fill: 'var(--chart-axis)', fontFamily: 'Archivo' };
  const tooltipStyle = {
    borderRadius: 10,
    border: '1px solid #DCE1E8',
    boxShadow: '0 12px 32px -8px rgba(11,22,38,0.18)',
    fontSize: 12,
    fontFamily: 'Archivo'
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Page header */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-h1 font-bold tracking-tight condensed">Fleet audit</h1>
          <p className="text-small text-ink-3 mt-1 max-w-[62ch]">
            Replay historical orders against your carton fleet, find dimension gaps, and benchmark EU PPWR void compliance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="relative">
            <span className="sr-only">Carrier</span>
            <Truck className="w-4 h-4 text-ink-3 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={selectedCarrierId}
              onChange={e => {
                setSelectedCarrierId(e.target.value);
                handleRunAudit(e.target.value, uploadedFile);
              }}
              className="select pl-9 w-auto min-w-[180px]"
            >
              {carriers.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          {uploadedFile ? (
            <div className="inline-flex items-center gap-2 px-3 h-9 rounded-ctl bg-ok-50 border border-ok-200 text-ok-700 text-small font-semibold">
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-[140px] font-mono text-caption">{uploadedFile.name}</span>
              <span className="chip chip-ok">{auditData?.orderCount} orders</span>
              <button
                type="button"
                onClick={() => handleRunAudit(selectedCarrierId, null, true)}
                className="ml-1 text-caption font-bold text-ink-3 hover:text-bad-700 cursor-pointer"
                title="Return to the standard demo dataset (120 orders)"
              >
                ✕ Back to demo
              </button>
            </div>
          ) : (
            <button onClick={() => handleRunAudit(selectedCarrierId, null, true)} disabled={isLoading} data-testid="run-demo-audit" className="btn btn-primary">
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
              {isLoading ? 'Running audit…' : 'Run demo audit'}
              <span className="hidden sm:inline font-normal">120 orders</span>
            </button>
          )}

          <label className="btn btn-secondary">
            <UploadCloud className="w-4 h-4 text-ink-3" />
            Upload order CSV
            <input type="file" accept=".csv" onChange={handleFileUpload} className="sr-only" />
          </label>

          <a
            href="/api/audit/sample-csv"
            download="sampleOrders.csv"
            className="btn btn-ghost"
            title="Download the expected CSV format with 120 orders"
          >
            <Download className="w-4 h-4" />
            Sample CSV
          </a>

          <a
            href="/api/audit/export-compliance-csv"
            download="eu-ppwr-2025-40-compliance-audit.csv"
            className="btn btn-secondary"
            title="Export persisted EU PPWR Article 10 & Article 24 compliance report (CSV)"
          >
            <ShieldCheck className="w-4 h-4 text-ok-600" />
            PPWR Report CSV
          </a>

          <a
            href="/api/audit/compliance-report"
            target="_blank"
            rel="noreferrer"
            data-testid="ppwr-dossier"
            className="btn btn-secondary"
            title="Open the print-ready EU PPWR compliance dossier (save as PDF from the print dialog)"
          >
            <FileText className="w-4 h-4 text-cobalt-600" />
            PPWR Dossier (PDF/Print)
          </a>
        </div>
      </header>

      {error && (
        <div className="alert alert-bad" role="alert">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold">Audit didn't run</p>
            <p className="text-caption opacity-90">{error}. Check the CSV columns against the sample file, or run the demo audit.</p>
          </div>
        </div>
      )}

      {boxAddedMessage && (
        <div className="alert alert-ok" role="status">
          <CheckCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{boxAddedMessage}</span>
        </div>
      )}

      {!auditData && isLoading && loadingPhase === 'quiet' && <div className="min-h-[420px]" aria-busy="true" />}

      {!auditData && isLoading && loadingPhase !== 'quiet' && (
        <div className="space-y-4" role="status" aria-busy="true" aria-label="Running audit">
          {loadingPhase === 'slow' && (
            <p className="text-small text-ink-3" role="status">
              Still running, {elapsedSeconds} s elapsed. Large files can take a while.
            </p>
          )}
          <div className="skeleton h-[118px] rounded-panel" />
          <div className="skeleton h-[220px] rounded-panel" />
          <div className="grid lg:grid-cols-2 gap-4">
            <div className="skeleton h-[300px] rounded-panel" />
            <div className="skeleton h-[300px] rounded-panel" />
          </div>
        </div>
      )}

      {!auditData && !isLoading && !error && (
        <div className="panel">
          <EmptyState
            icon={<FileSpreadsheet className="w-5 h-5" />}
            title="No audit yet"
            hint="Run the demo audit on 120 sample orders, or upload your own order CSV."
            action={
              <button onClick={() => handleRunAudit(selectedCarrierId, null, true)} className="btn btn-primary btn-sm">
                <RefreshCw className="w-3.5 h-3.5" /> Run demo audit
              </button>
            }
          />
        </div>
      )}

      {auditData && (
        <div className={`space-y-4 sm:space-y-5 transition-opacity ${isLoading ? 'opacity-60' : ''}`}>
          {/* KPI strip */}
          <section className="panel grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 overflow-hidden">
            <div className="p-4 sm:p-5 border-b sm:border-r xl:border-b-0 border-line">
              <div className="flex items-center justify-between text-caption text-ink-3">
                Projected monthly savings
                <TrendingDown className="w-4 h-4 text-ok-500" />
              </div>
              <div className="figure text-[36px] leading-[40px] text-ok-700 mt-2">
                €{auditData.fleetOptimization.projectedMonthlySavingsEur.toLocaleString()}
              </div>
              <div className="text-caption text-ink-3 mt-1">Scaled to 3,000 orders a month, vs manual</div>
            </div>

            <div className="p-4 sm:p-5 border-b xl:border-b-0 xl:border-r border-line">
              <div className="flex items-center justify-between text-caption text-ink-3">
                Orders over 50% void
                <ShieldCheck className="w-4 h-4 text-cobalt-500" />
              </div>
              <div className="flex items-baseline gap-2 mt-2">
                <span className="figure text-h1 text-bad-500 line-through decoration-2 decoration-bad-500/40">
                  {auditData.currentCatalogSummary.naivePpwrFailRatePct}%
                </span>
                <ArrowRight className="w-4 h-4 text-ink-4 self-center" />
                <span className="figure text-[36px] leading-[40px] text-ok-700">
                  {auditData.fleetOptimization.ppwrFailRateAfterRecommendationPct}%
                </span>
              </div>
              <div className="text-caption text-ink-3 mt-1">EU PPWR violations, manual vs BoxFit</div>
            </div>

            <div className="p-4 sm:p-5 border-b sm:border-b-0 sm:border-r border-line">
              <div className="flex items-center justify-between text-caption text-ink-3">
                Average empty space
                <Package className="w-4 h-4 text-ink-4" />
              </div>
              <div className="flex items-baseline gap-2 mt-2">
                <span className="figure text-h1 text-ink-4 line-through decoration-2 decoration-ink-4/50">
                  {auditData.currentCatalogSummary.naiveAvgEmptySpacePct}%
                </span>
                <ArrowRight className="w-4 h-4 text-ink-4 self-center" />
                <span className="figure text-[36px] leading-[40px] text-ink">
                  {auditData.fleetOptimization.avgEmptySpaceAfterRecommendationPct}%
                </span>
              </div>
              <div className="mt-2.5">
                <VoidGauge pct={auditData.fleetOptimization.avgEmptySpaceAfterRecommendationPct} size="sm" />
              </div>
            </div>

            <div className="p-4 sm:p-5">
              <div className="flex items-center justify-between text-caption text-ink-3">
                Cardboard saved
                <Boxes className="w-4 h-4 text-kraft-500" />
              </div>
              <div className="figure text-[36px] leading-[40px] text-ink mt-2">
                {auditData.fleetOptimization.totalCardboardSavedKg}
                <span className="text-h2 font-semibold text-ink-3 ml-1">kg</span>
              </div>
              <div className="text-caption text-ink-3 mt-1">Less packaging material in this batch</div>
            </div>
          </section>

          {auditData.fleetOptimization.redundantBoxCodes && auditData.fleetOptimization.redundantBoxCodes.length > 0 && (
            <div className="panel px-4 py-3 flex flex-wrap items-center justify-between gap-2 bg-warn-50/40 border-warn-200">
              <div className="text-caption text-ink-2">
                <strong className="text-ink">Unused cartons in this batch:</strong>{' '}
                {auditData.fleetOptimization.redundantBoxCodes.map(code => (
                  <span key={code} className="box-tag mr-1.5">{code}</span>
                ))}
                <span className="text-ink-3">0 orders needed these sizes — candidates for removal from warehouse floor.</span>
              </div>
            </div>
          )}

          {auditData.fleetOptimization.swapSuggestion && (
            <div className="panel px-4 py-3 text-caption text-ink-2 space-y-1" data-testid="swap-suggestion">
              <div>
                <strong className="text-ink">Fleet rationalisation:</strong> add{' '}
                <span className="box-tag">{auditData.fleetOptimization.swapSuggestion.addBoxCode}</span>
                {auditData.fleetOptimization.swapSuggestion.removeBoxCodes.length > 0 && (
                  <>
                    {' '}and retire{' '}
                    {auditData.fleetOptimization.swapSuggestion.removeBoxCodes.map(code => (
                      <span key={code} className="box-tag mr-1">{code}</span>
                    ))}
                  </>
                )}
              </div>
              <div className="text-ink-3">
                Shelf positions {auditData.fleetOptimization.swapSuggestion.shelfSlotsDelta > 0 ? '+' : ''}
                {auditData.fleetOptimization.swapSuggestion.shelfSlotsDelta}, about €
                {auditData.fleetOptimization.swapSuggestion.monthlySavingsEur.toFixed(2)} additional savings per month.
              </div>
            </div>
          )}

          {auditData.fleetOptimization.recommendations.length > 1 && (
            <div className="panel px-4 py-3 space-y-2" data-testid="secondary-recommendation">
              <div className="text-caption font-semibold text-ink">Complementary carton</div>
              {auditData.fleetOptimization.recommendations.slice(1).map((extra, offset) => (
                <div key={extra.suggestedBox.code} className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-caption text-ink-2 flex-1 min-w-[16rem]">
                    <span className="box-tag mr-1.5">{extra.suggestedBox.code}</span>
                    {extra.rationale}
                  </p>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={isAddingBox}
                    onClick={() => void handleAddRecommendedBox(offset + 1)}
                  >
                    <PlusCircle className="w-4 h-4" />
                    Add to catalog
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Recommendation hero */}
          {rec && (
            <section className="relative overflow-hidden rounded-panel bg-inverse text-white shadow-lift animate-rise-in">
              <div
                className="absolute inset-0 opacity-[0.07] pointer-events-none"
                style={{
                  backgroundImage:
                    'linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)',
                  backgroundSize: '24px 24px'
                }}
                aria-hidden="true"
              />
              <div className="relative grid md:grid-cols-[minmax(0,1fr)_260px] lg:grid-cols-[minmax(0,1fr)_300px] gap-6 p-5 sm:p-7">
                <div className="space-y-4 min-w-0">
                  <div className="flex items-center gap-2 text-caption text-cobalt-200">
                    <Sparkles className="w-4 h-4" />
                    Catalog gap found in this batch
                  </div>
                  <h2 className="text-[26px] leading-[30px] sm:text-[32px] sm:leading-[36px] font-bold condensed tracking-tight">
                    Add a{' '}
                    <span className="whitespace-nowrap">
                      {rec.suggestedBox.lengthCm} × {rec.suggestedBox.widthCm} × {rec.suggestedBox.heightCm} cm
                    </span>{' '}
                    carton
                  </h2>
                  <p className="text-small text-bay-text leading-relaxed max-w-[64ch]">{rec.rationale}</p>

                  <dl className="grid grid-cols-3 gap-px bg-white/10 rounded-ctl overflow-hidden max-w-lg">
                    <div className="bg-inverse/90 p-3">
                      <dt className="text-micro text-bay-text">Added savings</dt>
                      <dd className="figure text-h1 text-[#6EE7B7] mt-0.5">+€{rec.monthlySavingsEur.toLocaleString()}</dd>
                      <dd className="text-micro text-bay-text">per month</dd>
                    </div>
                    <div className="bg-inverse/90 p-3">
                      <dt className="text-micro text-bay-text">PPWR fines avoided</dt>
                      <dd className="figure text-h1 mt-0.5">{rec.ppwrViolationsReduced}</dd>
                      <dd className="text-micro text-bay-text">orders</dd>
                    </div>
                    <div className="bg-inverse/90 p-3">
                      <dt className="text-micro text-bay-text">Carton cost</dt>
                      <dd className="figure text-h1 mt-0.5">€{rec.suggestedBox.boxCostEur.toFixed(2)}</dd>
                      <dd className="text-micro text-bay-text">estimated</dd>
                    </div>
                  </dl>

                  <button
                    onClick={() => void handleAddRecommendedBox(0)}
                    data-testid="add-recommended-box"
                    disabled={isAddingBox}
                    className="btn btn-lg bg-white text-slate-900 hover:bg-white/90 font-bold"
                  >
                    <PlusCircle className="w-4 h-4 text-cobalt-500" />
                    {isAddingBox ? 'Adding to catalog…' : 'Add this box to the catalog'}
                  </button>
                </div>

                <div className="hidden md:flex flex-col items-center justify-center">
                  <IsoCarton l={rec.suggestedBox.lengthCm} w={rec.suggestedBox.widthCm} h={rec.suggestedBox.heightCm} />
                  <span className="box-tag mt-2 bg-transparent text-kraft-300 border-kraft-500">{rec.suggestedBox.code}</span>
                </div>
              </div>
            </section>
          )}

          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="panel">
              <div className="panel-head">
                <h3 className="panel-title">Shipping + carton cost</h3>
                <span className="panel-meta">Batch total, €</span>
              </div>
              <div className="h-72 p-2 pr-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={costChartData} margin={{ top: 16, right: 8, left: 0, bottom: 4 }} barGap={6}>
                    <CartesianGrid strokeDasharray="2 4" stroke="var(--chart-grid)" vertical={false} />
                    <XAxis dataKey="name" tick={axisTick} axisLine={{ stroke: 'var(--chart-grid)' }} tickLine={false} />
                    <YAxis unit="€" tick={axisTick} axisLine={false} tickLine={false} width={56} />
                    <Tooltip
                      formatter={(val: any) => [`€${Number(val).toFixed(2)}`, '']}
                      contentStyle={tooltipStyle}
                      cursor={{ fill: 'rgba(46,91,255,0.06)' }}
                    />
                    <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 8, fontFamily: 'Archivo' }} />
                    <Bar dataKey="Today (Manual)" fill="oklch(var(--ink-4))" radius={[5, 5, 0, 0]} maxBarSize={72} />
                    <Bar dataKey="BoxFit 3D (Current)" fill="oklch(var(--cobalt-500))" radius={[5, 5, 0, 0]} maxBarSize={72} />
                    <Bar dataKey="With Recommended Box" fill="oklch(var(--ok-500))" radius={[5, 5, 0, 0]} maxBarSize={72} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="panel">
              <div className="panel-head">
                <h3 className="panel-title">Empty-space distribution</h3>
                <span className="chip chip-bad">PPWR limit 50%</span>
              </div>
              <div className="h-72 p-2 pr-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={voidChartData} margin={{ top: 16, right: 8, left: 0, bottom: 4 }} barGap={2}>
                    <CartesianGrid strokeDasharray="2 4" stroke="var(--chart-grid)" vertical={false} />
                    <XAxis dataKey="name" tick={axisTick} axisLine={{ stroke: 'var(--chart-grid)' }} tickLine={false} />
                    <YAxis tick={axisTick} axisLine={false} tickLine={false} width={40} />
                    <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'rgba(46,91,255,0.06)' }} formatter={(val: any) => [`${val} orders`, '']} />
                    <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 8, fontFamily: 'Archivo' }} />
                    <Bar dataKey="Manual" fill="oklch(var(--bad-500))" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="BoxFit Current" fill="oklch(var(--cobalt-500))" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="With Recommended" fill="oklch(var(--ok-500))" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Field Procurement Requests / Article 24 Exception Logs (Deduplicated) */}
          <section className="panel overflow-hidden">
            <div className="panel-head">
              <div>
                <h3 className="panel-title">
                  <ClipboardList className="w-4 h-4 text-warn-600" />
                  New Carton Requests from the Floor (Article 24 PPWR)
                </h3>
                <p className="text-caption text-ink-3 mt-0.5">
                  Grouped empty-space violations (&gt;50%) from pack stations and mobile terminals.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="chip chip-warn">
                  {procurementLogs.length} {procurementLogs.length === 1 ? 'dimension' : 'dimensions'} ({procurementLogs.reduce((acc, l) => acc + (l.requestCount || 1), 0)} requests)
                </span>
                <button
                  onClick={loadProcurementLogs}
                  className="btn btn-ghost btn-sm"
                  title="Refresh requests"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingLogs ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {procurementLogs.length === 0 ? (
              <div className="p-6 text-center text-small text-ink-3">
                No empty-space violations have been logged from the floor yet. All packing so far is within EU PPWR limits.
              </div>
            ) : (
              <div className="overflow-auto max-h-[280px] scroll-thin">
                <table className="table min-w-[760px]">
                  <thead>
                    <tr>
                      <th>Last Packing Slip</th>
                      <th>Carton Used</th>
                      <th>Empty Space</th>
                      <th>Recommended New Size</th>
                      <th>Repeats</th>
                      <th className="text-right">Procurement Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {procurementLogs.map(log => (
                      <tr key={log.id}>
                        <td>
                          <div className="font-semibold text-ink condensed">{log.orderId}</div>
                          <div className="text-micro text-ink-4">
                            {new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • {new Date(log.timestamp).toLocaleDateString()}
                          </div>
                        </td>
                        <td>
                          <span className="box-tag">{log.usedBoxCode}</span>
                        </td>
                        <td className="font-semibold text-bad-600 tabular-nums">
                          {log.voidSpacePct}% void
                        </td>
                        <td>
                          <span className="chip chip-cobalt font-mono">
                            {log.idealLengthCm} × {log.idealWidthCm} × {log.idealHeightCm} cm
                          </span>
                        </td>
                        <td>
                          <span className="chip chip-warn font-mono">
                            {log.requestCount || 1}× {(log.requestCount || 1) === 1 ? 'request' : 'requests'}
                          </span>
                        </td>
                        <td className="text-right">
                          <button
                            onClick={() => handleAddProcurementBox(log)}
                            disabled={isAddingBox}
                            className="btn btn-sm btn-primary"
                            title="Add this size to the active warehouse catalog"
                          >
                            <PlusCircle className="w-3.5 h-3.5" />
                            Add to Fleet
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Orders table */}
          <section className="panel overflow-hidden">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 px-4 py-3.5 border-b border-line">
              <div>
                <h3 className="panel-title">
                  Simulated orders
                  <span className="text-ink-4 font-normal tabular-nums">
                    {filteredOrders.length} of {auditData.orderCount}
                  </span>
                </h3>
                <p className="text-caption text-ink-3 mt-0.5">Open any order in 3D to verify the packing physics.</p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFilterPpwrOnly(v => !v)}
                  data-testid="filter-violations"
                  aria-pressed={filterPpwrOnly}
                  className={`btn btn-sm ${filterPpwrOnly ? 'bg-bad-50 text-bad-700 border border-bad-100' : 'btn-secondary'}`}
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Manual violations only
                </button>
                <label className="relative flex-1 md:flex-none">
                  <span className="sr-only">Filter orders</span>
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-4" />
                  <input
                    type="search"
                    data-testid="filter-order-id"
                    placeholder="Order ID or box"
                    value={searchTerm}
                    onChange={e => setSearchTerm(e.target.value)}
                    className="input h-8 pl-9 w-full md:w-52 text-caption"
                  />
                </label>
              </div>
            </div>

            {filteredOrders.length === 0 ? (
              <EmptyState
                icon={<Search className="w-5 h-5" />}
                title="No orders match"
                hint="Clear the search or turn off the violations filter."
                action={
                  <button
                    onClick={() => {
                      setSearchTerm('');
                      setFilterPpwrOnly(false);
                    }}
                    className="btn btn-secondary btn-sm"
                  >
                    Clear filters
                  </button>
                }
              />
            ) : (
              <div className="overflow-auto max-h-[460px] scroll-thin">
                <table className="table min-w-[880px]">
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th className="text-right">Items</th>
                      <th>Manual box</th>
                      <th className="w-[120px]">Manual void</th>
                      <th>BoxFit box</th>
                      <th className="w-[120px]">BoxFit void</th>
                      <th className="text-right">Saved</th>
                      <th>EU PPWR</th>
                      <th className="text-right">
                        <span className="sr-only">Action</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredOrders.map(ord => (
                      <tr key={ord.orderId}>
                        <td className="font-semibold text-ink condensed whitespace-nowrap">{ord.orderId}</td>
                        <td className="text-right text-ink-2 tabular-nums">{ord.itemCount}</td>
                        <td className="text-ink-3 truncate max-w-[130px]">{ord.naiveBoxName}</td>
                        <td>
                          <div className="flex items-center gap-2">
                            <span className={`w-9 text-right tabular-nums font-medium ${ord.naiveEmptySpacePct > 50 ? 'text-bad-700' : 'text-ink-2'}`}>
                              {ord.naiveEmptySpacePct}%
                            </span>
                            <div className="flex-1 min-w-[48px]">
                              <VoidGauge pct={ord.naiveEmptySpacePct} size="sm" tone="neutral" />
                            </div>
                          </div>
                        </td>
                        <td className="truncate max-w-[150px]">
                          <span className="font-medium text-ink">{ord.optimizedBoxNames.join(', ')}</span>
                        </td>
                        <td>
                          <div className="flex items-center gap-2">
                            <span className={`w-9 text-right tabular-nums font-semibold ${ord.optimizedEmptySpacePct > 50 ? 'text-bad-700' : 'text-ok-700'}`}>
                              {ord.optimizedEmptySpacePct}%
                            </span>
                            <div className="flex-1 min-w-[48px]">
                              <VoidGauge pct={ord.optimizedEmptySpacePct} size="sm" />
                            </div>
                          </div>
                        </td>
                        <td className="text-right font-semibold text-ok-700 tabular-nums">€{ord.savingsEur.toFixed(2)}</td>
                        <td>
                          {ord.ppwrBefore !== ord.ppwrAfter ? (
                            <span className="chip chip-ok">Rescued</span>
                          ) : ord.ppwrAfter ? (
                            <span className="chip chip-neutral">Pass</span>
                          ) : (
                            <span className="chip chip-bad">Fail</span>
                          )}
                        </td>
                        <td className="text-right">
                          <button
                            onClick={() => onInspectOrder(ord.items, selectedCarrierId, ord.orderId)}
                            data-testid="inspect-order"
                            className="btn btn-sm btn-ghost text-cobalt-700 hover:text-cobalt-700 hover:bg-cobalt-50"
                            title="Open this order in the 3D pack station"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Inspect 3D
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
