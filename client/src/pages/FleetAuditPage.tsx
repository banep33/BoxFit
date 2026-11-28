import React, { useState, useEffect } from 'react';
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
  ResponsiveContainer,
  ReferenceLine
} from 'recharts';
import {
  TrendingDown,
  ShieldCheck,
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
  Info,
  ClipboardList
} from 'lucide-react';

interface FleetAuditPageProps {
  onInspectOrder: (items: OrderItemInput[], carrierId: string, orderId?: string) => void;
}

export const FleetAuditPage: React.FC<FleetAuditPageProps> = ({ onInspectOrder }) => {
  const [carriers, setCarriers] = useState<CarrierTariff[]>([]);
  const [selectedCarrierId, setSelectedCarrierId] = useState<string>('eu-express');
  const [auditData, setAuditData] = useState<BatchAuditResponse | null>(null);

  const [isLoading, setIsLoading] = useState<boolean>(true);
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

  // Load initial carriers and run demo audit on mount
  useEffect(() => {
    async function init() {
      try {
        setIsLoading(true);
        const [cat, logs] = await Promise.all([fetchCatalog(), fetchProcurementLogs().catch(() => [])]);
        setCarriers(cat.carriers);
        setProcurementLogs(logs);
        const initialCarrier = cat.carriers[0]?.id || 'eu-express';
        setSelectedCarrierId(initialCarrier);

        const audit = await runBatchAudit(initialCarrier);
        setAuditData(audit);
      } catch (err: any) {
        setError(err.message || 'Failed to load fleet audit');
      } finally {
        setIsLoading(false);
      }
    }
    init();
  }, []);

  const handleRunAudit = async (carrierId: string, fileOverride?: File | null, forceDemo?: boolean) => {
    try {
      setIsLoading(true);
      setError(null);
      const activeFile = forceDemo ? null : (fileOverride !== undefined ? fileOverride : uploadedFile);
      if (forceDemo) {
        setUploadedFile(null);
      } else if (fileOverride) {
        setUploadedFile(fileOverride);
      }

      const res = await runBatchAudit(carrierId, activeFile || undefined);
      setAuditData(res);
      setBoxAddedMessage(null);
    } catch (err: any) {
      setError(err.message || 'Audit execution failed');
    } finally {
      setIsLoading(false);
    }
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
        name: `Kutija ${log.idealLengthCm}×${log.idealWidthCm}×${log.idealHeightCm} cm`,
        lengthCm: log.idealLengthCm,
        widthCm: log.idealWidthCm,
        heightCm: log.idealHeightCm,
        maxWeightKg: 15,
        boxCostEur,
        cardboardWeightKg,
        active: true
      });
      await resolveProcurementLogs(log.idealLengthCm, log.idealWidthCm, log.idealHeightCm);
      setBoxAddedMessage(`Kutija "${boxCode}" uspešno dodata u aktivni katalog (${log.requestCount}× zabeležen zahtev)!`);
      // Re-run audit with the same active uploaded CSV if present
      await handleRunAudit(selectedCarrierId, uploadedFile);
      await loadProcurementLogs();
    } catch (err: any) {
      setError(err.message || 'Neuspešno dodavanje kutije');
    } finally {
      setIsAddingBox(false);
    }
  };

  const handleAddRecommendedBox = async () => {
    if (!auditData || auditData.fleetOptimization.recommendations.length === 0) return;
    const rec = auditData.fleetOptimization.recommendations[0];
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
      setBoxAddedMessage(`Kutija "${rec.suggestedBox.name}" uspešno dodata u katalog!`);
      // Re-run audit with the same active uploaded CSV if present so user's data is preserved!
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

  return (
    <div className="space-y-5">
      {/* Top Action Header */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-indigo-600" />
              <h1 className="text-lg font-bold text-slate-900">
                Batch Fleet Audit & EU PPWR Optimizer
              </h1>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Simulate historical orders, detect catalog dimension gaps, and benchmark EU PPWR void ratio compliance.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Carrier dropdown */}
            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs">
              <Truck className="w-3.5 h-3.5 text-slate-500" />
              <select
                value={selectedCarrierId}
                onChange={e => {
                  setSelectedCarrierId(e.target.value);
                  handleRunAudit(e.target.value, uploadedFile);
                }}
                className="bg-transparent font-medium text-slate-800 focus:outline-none cursor-pointer"
              >
                {carriers.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Run Demo Audit Button or Active Uploaded CSV Indicator */}
            {uploadedFile ? (
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-semibold shadow-sm animate-in fade-in">
                <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="truncate max-w-[150px] font-mono">{uploadedFile.name}</span>
                <span className="text-[10px] text-emerald-600 font-bold bg-emerald-100/80 px-1.5 py-0.2 rounded">
                  {auditData?.orderCount} naloga
                </span>
                <button
                  type="button"
                  onClick={() => handleRunAudit(selectedCarrierId, null, true)}
                  className="ml-1 px-1.5 py-0.5 rounded bg-emerald-200/80 hover:bg-rose-100 hover:text-rose-700 text-[10px] font-bold transition-colors cursor-pointer"
                  title="Vrati na standardni demo skup podataka (120 naloga)"
                >
                  ✕ Vrati Demo
                </button>
              </div>
            ) : (
              <button
                onClick={() => handleRunAudit(selectedCarrierId, null, true)}
                disabled={isLoading}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-xs shadow-sm transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                Run Demo Audit (120 Orders)
              </button>
            )}

            {/* Upload CSV */}
            <label className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 font-medium text-xs shadow-sm cursor-pointer transition-colors">
              <UploadCloud className="w-3.5 h-3.5 text-slate-500" />
              Upload Order CSV
              <input
                type="file"
                accept=".csv"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>

            {/* Download Sample CSV */}
            <a
              href="/api/audit/sample-csv"
              download="sampleOrders.csv"
              className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-slate-500 hover:text-indigo-600 font-medium text-xs transition-colors"
              title="Download standard CSV format with 120 orders"
            >
              <Download className="w-3.5 h-3.5" />
              Sample CSV
            </a>
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 p-3 rounded-xl text-xs flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {boxAddedMessage && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-3 rounded-xl text-xs flex items-center gap-2 animate-in fade-in">
          <CheckCircle className="w-4 h-4 shrink-0 text-emerald-600" />
          <span>{boxAddedMessage}</span>
        </div>
      )}

      {auditData && (
        <>
          {/* 4 Executive KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {/* KPI 1: Projected Monthly Savings */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center justify-between">
                <span>Projected Monthly Savings</span>
                <TrendingDown className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-extrabold text-emerald-600 leading-tight">
                €{auditData.fleetOptimization.projectedMonthlySavingsEur.toLocaleString()}
              </div>
              <div className="text-[11px] text-slate-500">
                Scaled to 3,000 orders/mo (Total vs. Manual)
              </div>
            </div>

            {/* KPI 2: PPWR Violations */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center justify-between">
                <span>EU PPWR Violations (&gt;50% void)</span>
                <ShieldCheck className="w-4 h-4 text-indigo-600" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-xl font-bold text-rose-600 line-through">
                  {auditData.currentCatalogSummary.naivePpwrFailRatePct}%
                </span>
                <ArrowRight className="w-4 h-4 text-slate-400" />
                <span className="text-2xl font-extrabold text-emerald-600">
                  {auditData.fleetOptimization.ppwrFailRateAfterRecommendationPct}%
                </span>
              </div>
              <div className="text-[11px] text-slate-500">
                Drastic compliance gain under EU 2025/40
              </div>
            </div>

            {/* KPI 3: Average Void Space */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center justify-between">
                <span>Average Void Space</span>
                <Package className="w-4 h-4 text-slate-600" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-xl font-bold text-slate-400 line-through">
                  {auditData.currentCatalogSummary.naiveAvgEmptySpacePct}%
                </span>
                <ArrowRight className="w-4 h-4 text-slate-400" />
                <span className="text-2xl font-extrabold text-indigo-600">
                  {auditData.fleetOptimization.avgEmptySpaceAfterRecommendationPct}%
                </span>
              </div>
              <div className="text-[11px] text-slate-500">
                Reduced shipping air and carton oversized tiers
              </div>
            </div>

            {/* KPI 4: Cardboard Waste Saved */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center justify-between">
                <span>Cardboard Waste Saved</span>
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-extrabold text-slate-900 leading-tight">
                {auditData.fleetOptimization.totalCardboardSavedKg} kg
              </div>
              <div className="text-[11px] text-slate-500">
                Lower packaging footprint & material cost
              </div>
            </div>
          </div>

          {/* Hero Action: Recommended New Box Candidate */}
          {auditData.fleetOptimization.recommendations.length > 0 && (
            <div className="bg-gradient-to-r from-indigo-900 to-slate-900 text-white rounded-xl p-5 shadow-md border border-indigo-800">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5 max-w-2xl">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-500/30 text-indigo-200 border border-indigo-400/30">
                    <Sparkles className="w-3.5 h-3.5 text-indigo-300" />
                    Fleet Recommendation (Discovered Catalog Gap)
                  </div>
                  <h3 className="text-lg font-bold text-white flex items-center gap-2">
                    Introduce Dimension: {auditData.fleetOptimization.recommendations[0].suggestedBox.lengthCm} × {auditData.fleetOptimization.recommendations[0].suggestedBox.widthCm} × {auditData.fleetOptimization.recommendations[0].suggestedBox.heightCm} cm
                  </h3>
                  <p className="text-xs text-indigo-200/90 leading-relaxed">
                    {auditData.fleetOptimization.recommendations[0].rationale}
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                    <span className="bg-slate-800/80 px-2 py-0.5 rounded border border-slate-700">
                      Estimated Cost: €{auditData.fleetOptimization.recommendations[0].suggestedBox.boxCostEur.toFixed(2)}
                    </span>
                    <span className="bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded border border-emerald-500/30 font-semibold">
                      +€{auditData.fleetOptimization.recommendations[0].monthlySavingsEur.toLocaleString()} / mo added savings
                    </span>
                    <span className="text-indigo-300">
                      Eliminates {auditData.fleetOptimization.recommendations[0].ppwrViolationsReduced} PPWR fines
                    </span>
                  </div>
                </div>

                <button
                  onClick={handleAddRecommendedBox}
                  disabled={isAddingBox}
                  className="px-5 py-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold text-xs shadow-lg transition-all flex items-center justify-center gap-2 shrink-0 cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" />
                  {isAddingBox ? 'Adding to Catalog...' : 'Add This Box to Active Catalog'}
                </button>
              </div>
            </div>
          )}

          {/* 2 Recharts Charts Side by Side */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Chart 1: Cost Comparison */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
              <div className="flex items-center justify-between mb-3 border-b border-slate-100 pb-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Total Shipping & Carton Cost (€)
                </h3>
                <span className="text-[11px] text-slate-400">Sample Batch Total</span>
              </div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={costChartData} margin={{ top: 20, right: 30, left: 10, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis unit="€" tick={{ fontSize: 11 }} />
                    <Tooltip
                      formatter={(val: any) => [`€${Number(val).toFixed(2)}`, '']}
                      contentStyle={{ borderRadius: '8px', fontSize: '12px' }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                    <Bar dataKey="Today (Manual)" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="BoxFit 3D (Current)" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="With Recommended Box" fill="#059669" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Chart 2: Void Space Distribution */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
              <div className="flex items-center justify-between mb-3 border-b border-slate-100 pb-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Void Space Distribution vs. EU PPWR 50% Threshold
                </h3>
                <span className="text-[11px] text-rose-600 font-semibold">PPWR Limit: 50%</span>
              </div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={voidChartData} margin={{ top: 20, right: 30, left: 10, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis unit=" pkts" tick={{ fontSize: 11 }} />
                    <Tooltip contentStyle={{ borderRadius: '8px', fontSize: '12px' }} />
                    <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                    <Bar dataKey="Manual" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="BoxFit Current" fill="#6366f1" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="With Recommended" fill="#10b981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Field Procurement Requests / Article 24 Exception Logs */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-amber-100 border border-amber-200 flex items-center justify-center text-amber-700">
                  <ClipboardList className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                    Zahtevi za Novim Ambalažama sa Terena (Član 24 PPWR)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Evidentirana prekoračenja praznog prostora (&gt;50%) sa mobilnih i radnih stanica.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                  {procurementLogs.length} {procurementLogs.length === 1 ? 'dimenzija' : 'dimenzije'} ({procurementLogs.reduce((acc, l) => acc + (l.requestCount || 1), 0)} incidenata)
                </span>
                <button
                  onClick={loadProcurementLogs}
                  className="p-1 rounded text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                  title="Osveži zahteve"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingLogs ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {procurementLogs.length === 0 ? (
              <div className="p-3 text-center text-xs text-slate-400 bg-slate-50 rounded-lg">
                Trenutno nema zabeleženih prekoračenja praznog prostora sa terena. Sva dosadašnja pakovanja su u okviru EU PPWR normi.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[260px] overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200 sticky top-0">
                    <tr>
                      <th className="py-2 px-3">Poslednja Otpremnica</th>
                      <th className="py-2 px-3">Korišćena Kutija</th>
                      <th className="py-2 px-3">Prazan Prostor</th>
                      <th className="py-2 px-3">Preporučena Nova Dimenzija</th>
                      <th className="py-2 px-3">Ponavljanja</th>
                      <th className="py-2 px-3 text-right">Nabavka Akcija</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {procurementLogs.map(log => (
                      <tr key={log.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-2 px-3">
                          <div className="font-mono font-bold text-slate-900">{log.orderId}</div>
                          <div className="text-[10px] text-slate-400">
                            {new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • {new Date(log.timestamp).toLocaleDateString()}
                          </div>
                        </td>
                        <td className="py-2 px-3 font-mono font-semibold text-slate-700">
                          {log.usedBoxCode}
                        </td>
                        <td className="py-2 px-3 font-bold text-rose-600">
                          {log.voidSpacePct}% void
                        </td>
                        <td className="py-2 px-3">
                          <span className="font-mono font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded text-[11px]">
                            {log.idealLengthCm} × {log.idealWidthCm} × {log.idealHeightCm} cm
                          </span>
                        </td>
                        <td className="py-2 px-3">
                          <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300">
                            {log.requestCount || 1}×
                            <span className="font-sans font-semibold text-[10px] text-amber-800">
                              {(log.requestCount || 1) === 1 ? 'zahtev' : 'zahteva'}
                            </span>
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right">
                          <button
                            onClick={() => handleAddProcurementBox(log)}
                            disabled={isAddingBox}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] transition-colors shadow-sm cursor-pointer"
                            title="Uvrsti ovu dimenziju u aktivni magacinski katalog"
                          >
                            <PlusCircle className="w-3 h-3" />
                            Dodaj u Flotu
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Interactive Audited Orders Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Simulated Orders ({filteredOrders.length} of {auditData.orderCount})
                </h3>
                <span className="text-[11px] text-slate-500">
                  Click "Inspect in 3D" on any order to verify cartonization physics live.
                </span>
              </div>

              <div className="flex items-center gap-3">
                <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={filterPpwrOnly}
                    onChange={e => setFilterPpwrOnly(e.target.checked)}
                    className="rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Show PPWR Violations Only</span>
                </label>

                <input
                  type="text"
                  placeholder="Filter order ID..."
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200 sticky top-0">
                  <tr>
                    <th className="py-2.5 px-3">Order ID</th>
                    <th className="py-2.5 px-3">Items</th>
                    <th className="py-2.5 px-3">Manual Box</th>
                    <th className="py-2.5 px-3">Manual Void</th>
                    <th className="py-2.5 px-3">BoxFit Box</th>
                    <th className="py-2.5 px-3">BoxFit Void</th>
                    <th className="py-2.5 px-3">Saved (€)</th>
                    <th className="py-2.5 px-3">EU PPWR</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredOrders.map(ord => (
                    <tr key={ord.orderId} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2 px-3 font-mono font-semibold text-slate-900">
                        {ord.orderId}
                      </td>
                      <td className="py-2 px-3 text-slate-600">
                        {ord.itemCount} pkts
                      </td>
                      <td className="py-2 px-3 text-slate-600 truncate max-w-[120px]">
                        {ord.naiveBoxName}
                      </td>
                      <td className="py-2 px-3 font-semibold text-rose-600">
                        {ord.naiveEmptySpacePct}%
                      </td>
                      <td className="py-2 px-3 font-semibold text-indigo-700 truncate max-w-[140px]">
                        {ord.optimizedBoxNames.join(', ')}
                      </td>
                      <td className="py-2 px-3 font-semibold text-emerald-600">
                        {ord.optimizedEmptySpacePct}%
                      </td>
                      <td className="py-2 px-3 font-bold text-emerald-600">
                        €{ord.savingsEur.toFixed(2)}
                      </td>
                      <td className="py-2 px-3">
                        {ord.ppwrBefore !== ord.ppwrAfter ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                            RESCUED
                          </span>
                        ) : ord.ppwrAfter ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                            PASS
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-800">
                            FAIL
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <button
                          onClick={() => onInspectOrder(ord.items, selectedCarrierId, ord.orderId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold text-[11px] transition-colors cursor-pointer"
                          title="Open this order in 3D Pack Station"
                        >
                          <Eye className="w-3 h-3" />
                          Inspect 3D
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
