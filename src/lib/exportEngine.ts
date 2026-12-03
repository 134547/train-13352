import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { apiFetch } from './api';

export interface ExportColumn {
  key: string;
  label: string;
  isCurrency?: boolean;
}

export interface PdfExportOptions {
  title: string;
  subtitle?: string;
  journeyName?: string;
  dateRange?: string;
  orientation?: 'portrait' | 'landscape';
  columns: ExportColumn[];
  rows: Array<Record<string, unknown>>;
  summaryLines?: Array<{ label: string; value: string }>;
  includeSignature?: boolean;
  fileName: string;
  reportType?: string;
}

function formatCellValue(val: unknown, isCurrency?: boolean): string {
  if (val === null || val === undefined || val === '') return '—';
  if (isCurrency) {
    const n = Number(val);
    if (!Number.isNaN(n)) return `Rs. ${n.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
  }
  return String(val);
}

async function recordReportExport(reportName: string, reportType: string, format: string, rowCount: number) {
  try {
    await apiFetch('/api/reports/history', {
      method: 'POST',
      body: JSON.stringify({
        report_name: reportName,
        report_type: reportType,
        export_format: format,
        row_count: rowCount,
      }),
    });
  } catch {
    // Non-blocking history logging
  }
}

export async function exportToPdf(opts: PdfExportOptions) {
  const doc = new jsPDF({
    orientation: opts.orientation || 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const generatedAt = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text('DHIU Jharkhand Journey Management System', 14, 10);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(opts.title, 14, 17);

  doc.setFontSize(8);
  doc.text(`Generated: ${generatedAt} IST`, pageWidth - 14, 10, { align: 'right' });
  if (opts.journeyName) doc.text(`Journey: ${opts.journeyName}`, pageWidth - 14, 15, { align: 'right' });
  if (opts.dateRange) doc.text(`Period: ${opts.dateRange}`, pageWidth - 14, 20, { align: 'right' });

  let startY = 30;
  if (opts.subtitle) {
    doc.setTextColor(71, 85, 105);
    doc.setFontSize(9);
    doc.text(opts.subtitle, 14, startY);
    startY += 6;
  }

  if (opts.summaryLines && opts.summaryLines.length > 0) {
    doc.setFillColor(241, 245, 249);
    const boxHeight = Math.ceil(opts.summaryLines.length / 3) * 8 + 4;
    doc.rect(14, startY, pageWidth - 28, boxHeight, 'F');
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(8.5);
    opts.summaryLines.forEach((item, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const x = 18 + col * ((pageWidth - 36) / 3);
      const y = startY + 6 + row * 8;
      doc.setFont('helvetica', 'bold');
      doc.text(`${item.label}: `, x, y);
      const labelW = doc.getTextWidth(`${item.label}: `);
      doc.setFont('helvetica', 'normal');
      doc.text(item.value, x + labelW, y);
    });
    startY += boxHeight + 6;
  }

  const head = [opts.columns.map((c) => c.label)];
  const body = opts.rows.map((r) => opts.columns.map((c) => formatCellValue(r[c.key], c.isCurrency)));

  autoTable(doc, {
    startY,
    head,
    body,
    styles: { fontSize: 8, cellPadding: 2.5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [30, 58, 138], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { top: 28, bottom: 22, left: 14, right: 14 },
    didDrawPage: () => {
      const pageCount = doc.getNumberOfPages();
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `DHIU Jharkhand Wing · Official Report · ${opts.title}`,
        14,
        pageHeight - 10
      );
      doc.text(
        `Page ${doc.getCurrentPageInfo().pageNumber} of ${pageCount}`,
        pageWidth - 14,
        pageHeight - 10,
        { align: 'right' }
      );
    },
  });

  if (opts.includeSignature) {
    const finalY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || startY + 20) + 14;
    if (finalY < pageHeight - 25) {
      doc.setFontSize(8.5);
      doc.setTextColor(51, 65, 85);
      doc.line(14, finalY, 68, finalY);
      doc.text('Prepared By (Admin)', 14, finalY + 5);
      doc.line(pageWidth - 74, finalY, pageWidth - 14, finalY);
      doc.text('Authorized Signature', pageWidth - 74, finalY + 5);
    }
  }

  doc.save(`${opts.fileName}.pdf`);
  await recordReportExport(opts.title, opts.reportType || 'Custom', 'PDF', opts.rows.length);
}

export async function exportToExcel(params: {
  fileName: string;
  reportName: string;
  reportType?: string;
  sheets: Array<{ name: string; columns: ExportColumn[]; rows: Array<Record<string, unknown>> }>;
}) {
  const wb = XLSX.utils.book_new();
  let totalRows = 0;

  for (const sh of params.sheets) {
    totalRows += sh.rows.length;
    const sheetData = sh.rows.map((row) => {
      const out: Record<string, unknown> = {};
      for (const col of sh.columns) {
        out[col.label] = row[col.key] ?? '';
      }
      return out;
    });
    const ws = XLSX.utils.json_to_sheet(sheetData.length > 0 ? sheetData : [{ Message: 'No records found' }]);
    const colWidths = sh.columns.map((c) => ({ wch: Math.max(14, c.label.length + 4) }));
    ws['!cols'] = colWidths;
    XLSX.utils.book_append_sheet(wb, ws, sh.name.slice(0, 31));
  }

  XLSX.writeFile(wb, `${params.fileName}.xlsx`);
  await recordReportExport(params.reportName, params.reportType || 'Excel', 'XLSX', totalRows);
}

export async function exportToCsv(params: {
  fileName: string;
  reportName: string;
  reportType?: string;
  columns: ExportColumn[];
  rows: Array<Record<string, unknown>>;
}) {
  const esc = (v: unknown) => {
    const s = String(v ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const header = params.columns.map((c) => esc(c.label)).join(',');
  const lines = params.rows.map((r) => params.columns.map((c) => esc(r[c.key])).join(','));
  const csv = [header, ...lines].join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${params.fileName}.csv`;
  a.click();
  URL.revokeObjectURL(url);

  await recordReportExport(params.reportName, params.reportType || 'CSV', 'CSV', params.rows.length);
}
