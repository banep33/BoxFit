import { PackedShipmentRecord } from '@boxfit/shared';
import { PpwrExceptionRow, ProcurementLog } from './storage/repository.js';

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

/** Quotes a CSV cell and neutralises spreadsheet formula injection (CWE-1236) in text values. */
export function csvEscape(value: unknown): string {
  let text = String(value ?? '');
  if (typeof value === 'string' && FORMULA_PREFIX.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

const CSV_HEADER =
  'record_type,record_id,order_id,timestamp,box_code,void_space_pct,carrier_or_ideal_box,occurrences,legal_basis_or_status';

export function buildComplianceCsv(
  shipments: PackedShipmentRecord[],
  exceptions: PpwrExceptionRow[],
  logs: ProcurementLog[]
): string {
  const rows = [CSV_HEADER];
  const push = (cells: unknown[]): number => rows.push(cells.map(csvEscape).join(','));

  for (const s of shipments) {
    push([
      'PACKED_SHIPMENT', s.id, s.orderId, s.timestamp, s.boxCodes.join('|'), s.voidSpacePct, s.carrierId,
      s.boxCount, `${s.ppwrStatus}${s.reason ? `: ${s.reason}` : ''}`
    ]);
  }
  for (const e of exceptions) {
    push(['ARTICLE_24_EXCEPTION', e.id, e.orderId, e.timestamp, e.boxCode, e.voidSpacePct, e.carrierId, 1, e.reason]);
  }
  for (const l of logs) {
    push([
      'PROCUREMENT_GAP', l.id, l.orderId, l.timestamp, l.usedBoxCode, l.voidSpacePct,
      `${l.idealLengthCm}x${l.idealWidthCm}x${l.idealHeightCm}cm`, l.requestCount || 1, l.status
    ]);
  }
  return rows.join('\n');
}

const escapeHtml = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`);

const pct = (part: number, total: number): string => (total === 0 ? '0.0' : ((part / total) * 100).toFixed(1));

interface ReportInput {
  shipments: PackedShipmentRecord[];
  exceptions: PpwrExceptionRow[];
  logs: ProcurementLog[];
  from?: string;
  to?: string;
}

export function buildComplianceReportHtml({ shipments, exceptions, logs, from, to }: ReportInput): string {
  const total = shipments.length;
  const passed = shipments.filter(s => s.ppwrStatus === 'PASS').length;
  const exempt = shipments.filter(s => s.ppwrStatus === 'EXEMPT_ART24').length;
  const violations = shipments.filter(s => s.ppwrStatus === 'VIOLATION').length;
  const avgVoid = total === 0 ? 0 : shipments.reduce((sum, s) => sum + s.voidSpacePct, 0) / total;
  const cardboardSaved = shipments.reduce((sum, s) => sum + (s.cardboardSavedKg ?? 0), 0);
  const period = `${from ? from.slice(0, 10) : 'start of records'} to ${to ? to.slice(0, 10) : new Date().toISOString().slice(0, 10)}`;

  const exceptionRows = exceptions
    .map(
      e => `<tr><td>${escapeHtml(e.id)}</td><td>${escapeHtml(e.orderId)}</td><td>${escapeHtml(e.timestamp.slice(0, 19).replace('T', ' '))}</td>
<td>${escapeHtml(e.boxCode)}</td><td>${e.voidSpacePct.toFixed(1)}%</td><td>${escapeHtml(e.reason)}</td></tr>`
    )
    .join('');
  const gapRows = logs
    .map(
      l => `<tr><td>${l.idealLengthCm} × ${l.idealWidthCm} × ${l.idealHeightCm} cm</td><td>${l.requestCount}</td>
<td>${escapeHtml(l.usedBoxCode)}</td><td>${l.voidSpacePct.toFixed(1)}%</td><td>€${l.potentialSavingsEur.toFixed(2)}</td><td>${escapeHtml(l.status)}</td></tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>EU PPWR Compliance Dossier • BoxFit 3D</title>
<style>
  :root { color-scheme: light; }
  body { font: 14px/1.5 system-ui, "Segoe UI", sans-serif; color: #1a1d24; margin: 0; background: #fff; }
  main { max-width: 56rem; margin: 0 auto; padding: 2rem 1.5rem 4rem; }
  h1 { font-size: 1.6rem; margin: 0 0 0.25rem; }
  h2 { font-size: 1.1rem; margin: 2rem 0 0.5rem; border-bottom: 1px solid #c9cdd6; padding-bottom: 0.25rem; }
  .meta { color: #4a5160; margin: 0 0 1.5rem; }
  .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr)); gap: 0.75rem; }
  .kpi { border: 1px solid #c9cdd6; border-radius: 0.5rem; padding: 0.75rem; }
  .kpi b { display: block; font-size: 1.4rem; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { text-align: left; border-bottom: 1px solid #dfe2e8; padding: 0.35rem 0.5rem; vertical-align: top; }
  th { background: #f2f4f7; }
  .empty { color: #4a5160; font-style: italic; }
  @media print { main { padding: 0; } h2 { break-after: avoid; } tr { break-inside: avoid; } }
</style>
</head>
<body>
<main>
  <h1>EU PPWR Compliance Dossier</h1>
  <p class="meta">Regulation (EU) 2025/40, Article 10 (empty-space ratio ≤ 50%), Article 24 (exceptions) and Annex IV.<br />
  Reporting period: ${escapeHtml(period)}. Generated ${escapeHtml(new Date().toISOString())}. Use the browser print dialog to save this report as PDF.</p>

  <h2>Summary</h2>
  <div class="kpis">
    <div class="kpi"><b>${total}</b>Packed shipments</div>
    <div class="kpi"><b>${pct(passed, total)}%</b>Compliant (≤ 50% void)</div>
    <div class="kpi"><b>${pct(exempt, total)}%</b>Article 24 exceptions (${exempt})</div>
    <div class="kpi"><b>${pct(violations, total)}%</b>Unresolved violations (${violations})</div>
    <div class="kpi"><b>${avgVoid.toFixed(1)}%</b>Average empty space</div>
    <div class="kpi"><b>${cardboardSaved.toFixed(2)} kg</b>Cardboard saved</div>
  </div>

  <h2>Article 24 exceptions</h2>
  ${exceptions.length === 0 ? '<p class="empty">No exceptions recorded.</p>' : `<table><thead><tr><th>Exception ID</th><th>Order</th><th>Time (UTC)</th><th>Box</th><th>Void</th><th>Justification</th></tr></thead><tbody>${exceptionRows}</tbody></table>`}

  <h2>Open requests for new carton dimensions</h2>
  ${logs.length === 0 ? '<p class="empty">No open procurement requests.</p>' : `<table><thead><tr><th>Ideal size</th><th>Requests</th><th>Box used</th><th>Void</th><th>Potential saving</th><th>Status</th></tr></thead><tbody>${gapRows}</tbody></table>`}
</main>
</body>
</html>`;
}
