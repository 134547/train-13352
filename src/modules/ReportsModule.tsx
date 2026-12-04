import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Bookmark,
  Calendar,
  Download,
  FileSpreadsheet,
  Filter,
  History,
  Layers,
  MapPin,
  Printer,
  RefreshCw,
  Save,
  Shield,
  Sliders,
  Ticket,
  Train,
  Trash2,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch, formatINR } from '../lib/api';
import { ExportColumn, exportToCsv, exportToExcel, exportToPdf } from '../lib/exportEngine';
import type { AuthUser, Journey, MetaPayload, StudentSummary } from '../types';

interface ReportsModuleProps {
  user: AuthUser;
  meta: MetaPayload;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

type ReportSectionId =
  | 'overview'
  | 'student'
  | 'khatabook'
  | 'income'
  | 'expense'
  | 'group-expense'
  | 'pending'
  | 'journey'
  | 'course'
  | 'class'
  | 'district'
  | 'village'
  | 'ticket'
  | 'pnr'
  | 'coach'
  | 'seat'
  | 'railway'
  | 'daily'
  | 'monthly'
  | 'yearly'
  | 'activity'
  | 'custom'
  | 'master'
  | 'saved'
  | 'history';

const SECTIONS: Array<{ id: ReportSectionId; label: string; group: string }> = [
  { id: 'overview', label: '01. Overview', group: 'Core' },
  { id: 'student', label: '02. Student Reports', group: 'Core' },
  { id: 'khatabook', label: '03. Khatabook Reports', group: 'Finance' },
  { id: 'income', label: '04. Income Reports', group: 'Finance' },
  { id: 'expense', label: '05. Expense Reports', group: 'Finance' },
  { id: 'group-expense', label: '06. Group Expense Reports', group: 'Finance' },
  { id: 'pending', label: '07. Pending Payment Reports', group: 'Finance' },
  { id: 'journey', label: '08. Journey Reports', group: 'Travel' },
  { id: 'course', label: '09. Course Reports', group: 'Academic' },
  { id: 'class', label: '10. Class Reports', group: 'Academic' },
  { id: 'district', label: '11. District Reports', group: 'Geo' },
  { id: 'village', label: '12. Village Reports', group: 'Geo' },
  { id: 'ticket', label: '13. Ticket Reports', group: 'Railway' },
  { id: 'pnr', label: '14. PNR Reports', group: 'Railway' },
  { id: 'coach', label: '15. Coach Reports', group: 'Railway' },
  { id: 'seat', label: '16. Seat & Berth Reports', group: 'Railway' },
  { id: 'railway', label: '17. Railway & Train Reports', group: 'Railway' },
  { id: 'daily', label: '18. Daily Reports', group: 'Period' },
  { id: 'monthly', label: '19. Monthly Reports', group: 'Period' },
  { id: 'yearly', label: '20. Yearly Reports', group: 'Period' },
  { id: 'activity', label: '21. User Activity Reports', group: 'Audit' },
  { id: 'custom', label: '22. Custom Report Builder', group: 'Builder' },
  { id: 'master', label: '23. Complete Master Report', group: 'Builder' },
  { id: 'saved', label: '24. Saved Reports', group: 'Builder' },
  { id: 'history', label: '25. Report History', group: 'Audit' },
];

const COLORS = ['#1d4ed8', '#0d9488', '#d97706', '#dc2626', '#6366f1', '#0891b2'];

export const ReportsModule: React.FC<ReportsModuleProps> = ({ user, meta, onNotify }) => {
  const [section, setSection] = useState<ReportSectionId>('overview');
  const [pdfOrientation, setPdfOrientation] = useState<'portrait' | 'landscape'>('landscape');

  // Shared filters
  const [journeyFilter, setJourneyFilter] = useState('');
  const [courseFilter, setCourseFilter] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [districtFilter, setDistrictFilter] = useState('');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [coachFilter, setCoachFilter] = useState('');
  const [berthFilter, setBerthFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [masterJourneyId, setMasterJourneyId] = useState('');

  // Data stores
  const [overview, setOverview] = useState<any>(null);
  const [journeys, setJourneys] = useState<Journey[]>([]);
  const [students, setStudents] = useState<StudentSummary[]>([]);
  const [studentReport, setStudentReport] = useState<any>(null);
  const [masterReport, setMasterReport] = useState<any>(null);
  const [customRows, setCustomRows] = useState<Array<Record<string, unknown>>>([]);
  const [savedTemplates, setSavedTemplates] = useState<Array<Record<string, unknown>>>([]);
  const [reportHistory, setReportHistory] = useState<Array<Record<string, unknown>>>([]);
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, unknown>>>([]);
  const [trains13352, setTrains13352] = useState<any>(null);
  const [rncDtoTrains, setRncDtoTrains] = useState<any[]>([]);

  // Custom Builder State
  const [customSource, setCustomSource] = useState('students');
  const [customSortBy, setCustomSortBy] = useState('');
  const [customSortDir, setCustomSortDir] = useState<'asc' | 'desc'>('asc');
  const [selectedColumns, setSelectedColumns] = useState<string[]>([]);
  const [templateName, setTemplateName] = useState('');
  const [page, setPage] = useState(1);

  const loadBase = async () => {
    try {
      const q = journeyFilter ? `?journeyId=${journeyFilter}` : '';
      const [ov, jr, st, tpl, hist, aud, t13352, rnc] = await Promise.all([
        apiFetch(`/api/reports/overview${q}`),
        apiFetch<{ journeys: Journey[] }>('/api/journeys?archived=all'),
        apiFetch<{ students: StudentSummary[] }>('/api/students'),
        apiFetch<{ templates: Array<Record<string, unknown>> }>('/api/reports/templates'),
        apiFetch<{ history: Array<Record<string, unknown>> }>('/api/reports/history'),
        user.id > 0
          ? apiFetch<{ logs: Array<Record<string, unknown>> }>('/api/reports/audit').catch(() => ({ logs: [] }))
          : Promise.resolve({ logs: [] }),
        apiFetch('/api/trains/13352/live'),
        apiFetch<{ trains: any[] }>('/api/trains/ranchi-daltonganj/list'),
      ]);
      setOverview(ov);
      setJourneys(jr.journeys || []);
      setStudents(st.students || []);
      setSavedTemplates(tpl.templates || []);
      setReportHistory(hist.history || []);
      setAuditLogs(aud.logs || []);
      setTrains13352(t13352);
      setRncDtoTrains(rnc.trains || []);
      if (st.students?.length && !selectedStudentId) setSelectedStudentId(String(st.students[0].id));
      if (jr.journeys?.length && !masterJourneyId) setMasterJourneyId(String(jr.journeys[0].id));
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load reporting data.');
    }
  };

  useEffect(() => {
    loadBase();
  }, [journeyFilter]);

  // Load individual student complete report
  useEffect(() => {
    if (section === 'student' && selectedStudentId) {
      const q = journeyFilter ? `?journeyId=${journeyFilter}` : '';
      apiFetch(`/api/students/${selectedStudentId}${q}`).then(setStudentReport).catch(() => {});
    }
  }, [section, selectedStudentId, journeyFilter]);

  // Load Journey Master Report
  useEffect(() => {
    if (section === 'master' && masterJourneyId) {
      apiFetch(`/api/reports/journey/${masterJourneyId}/master`).then(setMasterReport).catch(() => {});
    }
  }, [section, masterJourneyId]);

  // Query dynamic custom/filtered table for active section
  const activeQuerySource = useMemo(() => {
    if (['khatabook', 'pending'].includes(section)) return section === 'pending' ? 'payments' : 'transactions';
    if (['income', 'expense', 'daily', 'monthly', 'yearly'].includes(section)) return section === 'expense' ? 'expenses' : 'transactions';
    if (section === 'group-expense') return 'group_expenses';
    if (['ticket', 'pnr', 'coach', 'seat'].includes(section)) return 'tickets';
    if (section === 'journey') return 'journeys';
    if (['course', 'class', 'district', 'village'].includes(section)) return 'students';
    if (section === 'activity') return 'audit_logs';
    if (section === 'custom') return customSource;
    return 'students';
  }, [section, customSource]);

  const runSectionQuery = async () => {
    try {
      const res = await apiFetch<{ rows: Array<Record<string, unknown>>; allRows: Array<Record<string, unknown>> }>('/api/reports/custom', {
        method: 'POST',
        body: JSON.stringify({
          dataSource: activeQuerySource,
          filters: {
            journeyId: journeyFilter ? Number(journeyFilter) : null,
            courseId: courseFilter ? Number(courseFilter) : null,
            classId: classFilter ? Number(classFilter) : null,
            districtId: districtFilter ? Number(districtFilter) : null,
            paymentMethod: paymentMethodFilter || null,
            categoryId: categoryFilter ? Number(categoryFilter) : null,
            txType: section === 'income' ? 'INCOME' : section === 'expense' ? 'EXPENSE' : null,
            coach: coachFilter || null,
            berthType: berthFilter || null,
            status: statusFilter || null,
            startDate: startDate || null,
            endDate: endDate || null,
          },
          sortBy: customSortBy || undefined,
          sortDir: customSortDir,
          page: 1,
          pageSize: 500,
        }),
      });
      setCustomRows(res.allRows || []);
      if (res.allRows?.length && selectedColumns.length === 0) {
        setSelectedColumns(Object.keys(res.allRows[0]).slice(0, 8));
      }
    } catch {
      setCustomRows([]);
    }
  };

  useEffect(() => {
    if (!['overview', 'student', 'master', 'railway', 'saved', 'history'].includes(section)) {
      runSectionQuery();
    }
  }, [
    section,
    activeQuerySource,
    journeyFilter,
    courseFilter,
    classFilter,
    districtFilter,
    paymentMethodFilter,
    categoryFilter,
    coachFilter,
    berthFilter,
    statusFilter,
    startDate,
    endDate,
    customSortBy,
    customSortDir,
  ]);

  const availableColumns = useMemo(() => {
    if (customRows.length === 0) return [];
    return Object.keys(customRows[0]);
  }, [customRows]);

  const effectiveColumns: ExportColumn[] = useMemo(() => {
    const keys = section === 'custom' && selectedColumns.length > 0 ? selectedColumns : availableColumns.slice(0, 9);
    return keys.map((k) => ({
      key: k,
      label: k.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase()),
      isCurrency: ['amount', 'balance', 'total_received', 'total_expenses', 'personal_expenses', 'group_expenses', 'pending_amount', 'total_amount', 'fare', 'total_income'].includes(k),
    }));
  }, [section, selectedColumns, availableColumns]);

  const resetFilters = () => {
    setJourneyFilter('');
    setCourseFilter('');
    setClassFilter('');
    setDistrictFilter('');
    setPaymentMethodFilter('');
    setCategoryFilter('');
    setCoachFilter('');
    setBerthFilter('');
    setStatusFilter('');
    setStartDate('');
    setEndDate('');
  };

  const handleSaveTemplate = async () => {
    if (!templateName.trim()) {
      onNotify('error', 'Enter a template name first.');
      return;
    }
    try {
      await apiFetch('/api/reports/templates', {
        method: 'POST',
        body: JSON.stringify({
          name: templateName.trim(),
          data_source: customSource,
          filters_json: JSON.stringify({ journeyFilter, courseFilter, classFilter, districtFilter, paymentMethodFilter, categoryFilter, coachFilter, berthFilter, statusFilter, startDate, endDate }),
          columns_json: JSON.stringify(selectedColumns),
          sort_by: customSortBy,
          sort_dir: customSortDir,
        }),
      });
      onNotify('success', 'Report template saved.');
      setTemplateName('');
      loadBase();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save template.');
    }
  };

  const handleExportMasterExcel = async () => {
    if (!masterReport) return;
    await exportToExcel({
      fileName: `Master_Report_${masterReport.journey.journey_code}`,
      reportName: `Complete Journey Master Report — ${masterReport.journey.name}`,
      reportType: 'Complete Journey Master Report',
      sheets: [
        {
          name: 'Summary',
          columns: [
            { key: 'metric', label: 'Metric' },
            { key: 'value', label: 'Value' },
          ],
          rows: Object.entries(masterReport.overview.metrics).map(([metric, value]) => ({ metric, value })),
        },
        {
          name: 'Students_Financial',
          columns: [
            { key: 'student_uid', label: 'Student ID' },
            { key: 'full_name', label: 'Name' },
            { key: 'course_code', label: 'Course' },
            { key: 'class_name', label: 'Class' },
            { key: 'district_name', label: 'District' },
            { key: 'total_received', label: 'Received' },
            { key: 'personal_expenses', label: 'Personal Exp' },
            { key: 'group_expenses', label: 'Group Exp' },
            { key: 'balance', label: 'Balance' },
          ],
          rows: masterReport.students,
        },
        {
          name: 'Ticket_PNR_Coach',
          columns: [
            { key: 'pnr', label: 'PNR' },
            { key: 'student_name', label: 'Student' },
            { key: 'coach', label: 'Coach' },
            { key: 'seat_number', label: 'Seat' },
            { key: 'berth_type', label: 'Berth' },
            { key: 'booking_status', label: 'Status' },
            { key: 'fare', label: 'Fare' },
          ],
          rows: masterReport.passengers,
        },
        {
          name: 'Transactions',
          columns: [
            { key: 'tx_date', label: 'Date' },
            { key: 'tx_code', label: 'Ref' },
            { key: 'tx_type', label: 'Type' },
            { key: 'title', label: 'Description' },
            { key: 'payment_method', label: 'Mode' },
            { key: 'amount', label: 'Amount' },
          ],
          rows: masterReport.transactions,
        },
      ],
    });
    onNotify('success', 'Complete Journey Master Excel workbook downloaded.');
    loadBase();
  };

  const handleExportMasterPdf = async () => {
    if (!masterReport) return;
    const m = masterReport.overview.metrics;
    await exportToPdf({
      title: `Complete Journey Master Report — ${masterReport.journey.name}`,
      subtitle: `Code: ${masterReport.journey.journey_code} | ${masterReport.journey.start_date} to ${masterReport.journey.end_date} | ${masterReport.journey.departure_station} -> ${masterReport.journey.destination_station}`,
      journeyName: masterReport.journey.name,
      dateRange: `${masterReport.journey.start_date} to ${masterReport.journey.end_date}`,
      orientation: pdfOrientation,
      columns: [
        { key: 'student_uid', label: 'ID' },
        { key: 'full_name', label: 'Student Name' },
        { key: 'class_name', label: 'Class' },
        { key: 'district_name', label: 'District' },
        { key: 'total_received', label: 'Received', isCurrency: true },
        { key: 'total_expenses', label: 'Expenses', isCurrency: true },
        { key: 'balance', label: 'Balance', isCurrency: true },
      ],
      rows: masterReport.students,
      summaryLines: [
        { label: 'Total Students', value: String(m.totalStudents) },
        { label: 'Confirmed Tickets', value: String(m.confirmedTickets) },
        { label: 'Money Collected', value: formatINR(m.totalMoneyCollected) },
        { label: 'Total Expenses', value: formatINR(m.totalJourneyExpenses) },
        { label: 'Cash Balance', value: formatINR(m.cashBalance) },
        { label: 'Online Balance', value: formatINR(m.onlineBalance) },
      ],
      includeSignature: true,
      fileName: `Master_Report_${masterReport.journey.journey_code}`,
      reportType: 'Complete Journey Master Report',
    });
    onNotify('success', 'Complete Journey Master PDF downloaded.');
    loadBase();
  };

  const currentSectionTitle = SECTIONS.find((s) => s.id === section)?.label || 'Report';
  const paginatedRows = customRows.slice((page - 1) * 50, page * 50);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="no-print flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white tracking-tight">Reports &amp; Analytics</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            25 integrated reporting modules pulling verified records from the database.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={pdfOrientation}
            onChange={(e) => setPdfOrientation(e.target.value as 'portrait' | 'landscape')}
            className="min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
          >
            <option value="landscape">A4 Landscape PDF</option>
            <option value="portrait">A4 Portrait PDF</option>
          </select>

          {!['overview', 'student', 'master', 'railway', 'saved', 'history'].includes(section) && (
            <>
              <button
                type="button"
                onClick={() => exportToPdf({
                  title: currentSectionTitle,
                  orientation: pdfOrientation,
                  journeyName: journeys.find((j) => String(j.id) === journeyFilter)?.name,
                  dateRange: startDate || endDate ? `${startDate || 'Start'} to ${endDate || 'Today'}` : undefined,
                  columns: effectiveColumns,
                  rows: customRows,
                  includeSignature: true,
                  fileName: `DHIU_${section}_Report`,
                  reportType: currentSectionTitle,
                }).then(loadBase)}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-blue-600 text-white px-3.5 py-1.5 text-xs font-semibold active:scale-[0.98]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>PDF</span>
              </button>
              <button
                type="button"
                onClick={() => exportToExcel({
                  fileName: `DHIU_${section}_Report`,
                  reportName: currentSectionTitle,
                  reportType: currentSectionTitle,
                  sheets: [{ name: section.slice(0, 28), columns: effectiveColumns, rows: customRows }],
                }).then(loadBase)}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium active:scale-[0.98]"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Excel</span>
              </button>
              <button
                type="button"
                onClick={() => exportToCsv({
                  fileName: `DHIU_${section}_Report`,
                  reportName: currentSectionTitle,
                  reportType: currentSectionTitle,
                  columns: effectiveColumns,
                  rows: customRows,
                }).then(loadBase)}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium active:scale-[0.98]"
              >
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium active:scale-[0.98]"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Mobile Compact Report Switcher (replaces tall 25-button stack on phones) */}
      <div className="no-print lg:hidden space-y-2">
        <select
          value={section}
          onChange={(e) => { setSection(e.target.value as ReportSectionId); setPage(1); setSelectedColumns([]); }}
          aria-label="Choose report section"
          className="w-full min-h-[44px] rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-xs font-bold text-slate-900 dark:text-white shadow-xs"
        >
          {SECTIONS.map((s) => (
            <option key={s.id} value={s.id}>{s.label} ({s.group})</option>
          ))}
        </select>
        <div className="flex overflow-x-auto no-scrollbar gap-1.5 pb-0.5">
          {SECTIONS.slice(0, 12).map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => { setSection(s.id); setPage(1); setSelectedColumns([]); }}
              className={`shrink-0 px-3 py-1.5 rounded-xl text-[11px] font-semibold transition-colors ${
                section === s.id
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {s.label.replace(/^\d+\.\s*/, '')}
            </button>
          ))}
        </div>
      </div>

      {/* Main Split: 25-Section Navigation (Desktop) + Report Canvas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="no-print hidden lg:block lg:col-span-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 max-h-[720px] overflow-y-auto space-y-0.5 shadow-xs">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => { setSection(s.id); setPage(1); setSelectedColumns([]); }}
              className={`w-full text-left px-3 py-2 rounded-xl text-xs font-medium transition-colors flex items-center justify-between ${
                section === s.id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <span className="truncate">{s.label}</span>
              <span className={`text-[10px] ${section === s.id ? 'text-blue-100' : 'text-slate-400'}`}>{s.group}</span>
            </button>
          ))}
        </div>

        <div className="lg:col-span-9 space-y-4">
          {/* Global Filter Strip */}
          {!['railway', 'saved', 'history'].includes(section) && (
            <div className="no-print rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2.5 shadow-xs">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                  <Filter className="w-3.5 h-3.5 text-blue-600" />
                  <span>Report Filters</span>
                </span>
                <button type="button" onClick={resetFilters} className="text-blue-600 hover:underline flex items-center gap-1 font-medium">
                  <RefreshCw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2 text-xs">
                <select value={journeyFilter} onChange={(e) => setJourneyFilter(e.target.value)} className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5">
                  <option value="">All Journeys</option>
                  {journeys.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}
                </select>
                <select value={courseFilter} onChange={(e) => { setCourseFilter(e.target.value); setClassFilter(''); }} className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5">
                  <option value="">All Courses</option>
                  {meta.courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
                </select>
                <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5">
                  <option value="">All Classes</option>
                  {meta.classes.filter((cl) => !courseFilter || String(cl.course_id) === courseFilter).map((cl) => (
                    <option key={cl.id} value={cl.id}>{cl.course_code} · {cl.name}</option>
                  ))}
                </select>
                <select value={districtFilter} onChange={(e) => setDistrictFilter(e.target.value)} className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5">
                  <option value="">All Districts</option>
                  {meta.districts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
                <select value={paymentMethodFilter} onChange={(e) => setPaymentMethodFilter(e.target.value)} className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5">
                  <option value="">All Modes</option>
                  <option value="CASH">Cash</option>
                  <option value="ONLINE">All Online</option>
                  <option value="UPI">UPI</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                </select>
                <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5">
                  <option value="">All Categories</option>
                  {meta.expenseCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <input placeholder="Coach (e.g. S1)" value={coachFilter} onChange={(e) => setCoachFilter(e.target.value.toUpperCase())} className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5" />
                <select value={berthFilter} onChange={(e) => setBerthFilter(e.target.value)} className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5">
                  <option value="">All Berths</option>
                  {['LB', 'MB', 'UB', 'SL', 'SU'].map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
                <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} title="Start Date" className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5" />
                <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} title="End Date" className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5" />
              </div>
            </div>
          )}

          {/* 01. OVERVIEW */}
          {section === 'overview' && overview && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-5 gap-2.5">
                {[
                  { label: 'Total Students', val: overview.metrics.totalStudents, go: 'course' as ReportSectionId },
                  { label: 'Active Students', val: overview.metrics.activeStudents, go: 'student' as ReportSectionId },
                  { label: 'Total Journeys', val: overview.metrics.totalJourneys, go: 'journey' as ReportSectionId },
                  { label: 'Completed Journeys', val: overview.metrics.completedJourneys, go: 'journey' as ReportSectionId },
                  { label: 'Archived Journeys', val: overview.metrics.archivedJourneys, go: 'journey' as ReportSectionId },
                  { label: 'Total Tickets', val: overview.metrics.totalTickets, go: 'ticket' as ReportSectionId },
                  { label: 'Confirmed Tickets', val: overview.metrics.confirmedTickets, go: 'ticket' as ReportSectionId },
                  { label: 'RAC Tickets', val: overview.metrics.racTickets, go: 'ticket' as ReportSectionId },
                  { label: 'Waiting List', val: overview.metrics.waitingListTickets, go: 'ticket' as ReportSectionId },
                  { label: 'Without Tickets', val: overview.metrics.studentsWithoutTickets, go: 'ticket' as ReportSectionId },
                  { label: 'Total Coaches', val: overview.metrics.totalCoaches, go: 'coach' as ReportSectionId },
                  { label: 'Assigned Seats', val: overview.metrics.totalAssignedSeats, go: 'seat' as ReportSectionId },
                  { label: 'Money Collected', val: formatINR(overview.metrics.totalMoneyCollected), go: 'income' as ReportSectionId },
                  { label: 'Cash Received', val: formatINR(overview.metrics.totalCashReceived), go: 'khatabook' as ReportSectionId },
                  { label: 'Online Payments', val: formatINR(overview.metrics.totalOnlinePayments), go: 'khatabook' as ReportSectionId },
                  { label: 'Personal Expenses', val: formatINR(overview.metrics.totalPersonalExpenses), go: 'expense' as ReportSectionId },
                  { label: 'Group Expenses', val: formatINR(overview.metrics.totalGroupExpenses), go: 'group-expense' as ReportSectionId },
                  { label: 'Journey Expenses', val: formatINR(overview.metrics.totalJourneyExpenses), go: 'expense' as ReportSectionId },
                  { label: 'Pending Payments', val: formatINR(overview.metrics.totalPendingPayments), go: 'pending' as ReportSectionId },
                  { label: 'Remaining Balance', val: formatINR(overview.metrics.totalRemainingBalance), go: 'khatabook' as ReportSectionId },
                ].map((m) => (
                  <button
                    key={m.label}
                    type="button"
                    onClick={() => setSection(m.go)}
                    className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-left hover:border-blue-500 active:scale-[0.98] transition-all shadow-xs"
                  >
                    <div className="text-[11px] text-slate-500 truncate">{m.label}</div>
                    <div className="text-base font-bold font-mono tabular-nums mt-0.5 text-slate-900 dark:text-white">{m.val}</div>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs">
                  <h3 className="text-xs font-bold mb-2">Class-wise Student &amp; Confirmed Ticket Distribution</h3>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={overview.charts.classStats}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                        <XAxis dataKey="class_name" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey="students" name="Students" fill="#1d4ed8" />
                        <Bar dataKey="confirmed_tickets" name="Confirmed" fill="#10b981" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <h3 className="text-xs font-bold mb-2">Expense Categories Breakdown</h3>
                  <div className="h-56">
                    {overview.charts.expenseCategories.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-xs text-slate-400">No expenses recorded yet.</div>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie data={overview.charts.expenseCategories} dataKey="amount" nameKey="category" cx="50%" cy="50%" outerRadius={75}>
                            {overview.charts.expenseCategories.map((_: unknown, i: number) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                          </Pie>
                          <Tooltip formatter={(v: unknown) => formatINR(Number(v))} />
                          <Legend wrapperStyle={{ fontSize: 10 }} />
                        </PieChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 md:col-span-2">
                  <h3 className="text-xs font-bold mb-2">Journey-wise Financial Comparison</h3>
                  <div className="h-56">
                    {overview.charts.journeyComparison.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-xs text-slate-400">No journeys yet.</div>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={overview.charts.journeyComparison}>
                          <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                          <XAxis dataKey="journey_code" tick={{ fontSize: 10 }} />
                          <YAxis tick={{ fontSize: 10 }} />
                          <Tooltip formatter={(v: unknown) => formatINR(Number(v))} />
                          <Legend wrapperStyle={{ fontSize: 11 }} />
                          <Bar dataKey="income" name="Income" fill="#16a34a" />
                          <Bar dataKey="expenses" name="Expenses" fill="#dc2626" />
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 02. STUDENT COMPLETE REPORT */}
          {section === 'student' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold">Individual Student Complete Report</h2>
                  <p className="text-xs text-slate-500">Profile, journey ticket, and chronological Khatabook statement.</p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={selectedStudentId}
                    onChange={(e) => setSelectedStudentId(e.target.value)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                  >
                    {students.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.student_uid})</option>)}
                  </select>
                  {studentReport && (
                    <button
                      type="button"
                      onClick={() => exportToPdf({
                        title: `Student Complete Report — ${studentReport.student.full_name}`,
                        subtitle: `${studentReport.student.student_uid} | ${studentReport.student.course_code || ''} ${studentReport.student.class_name || ''} | ${studentReport.student.district_name || ''}`,
                        orientation: pdfOrientation,
                        columns: [
                          { key: 'date', label: 'Date' },
                          { key: 'tx_code', label: 'Ref' },
                          { key: 'title', label: 'Particulars' },
                          { key: 'payment_method', label: 'Mode' },
                          { key: 'debit', label: 'Debit', isCurrency: true },
                          { key: 'credit', label: 'Credit', isCurrency: true },
                          { key: 'running_balance', label: 'Balance', isCurrency: true },
                        ],
                        rows: studentReport.transactions,
                        includeSignature: true,
                        fileName: `Student_Report_${studentReport.student.student_uid}`,
                        reportType: 'Student Complete Report',
                      }).then(loadBase)}
                      className="px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold"
                    >
                      Download PDF
                    </button>
                  )}
                </div>
              </div>

              {studentReport && (
                <div className="space-y-4 text-xs">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 dark:bg-slate-950 p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                    <div><span className="text-slate-500 block">Name</span><span className="font-bold">{studentReport.student.full_name}</span></div>
                    <div><span className="text-slate-500 block">Course &amp; Class</span><span className="font-semibold">{studentReport.student.course_code} · {studentReport.student.class_name}</span></div>
                    <div><span className="text-slate-500 block">District / Village</span><span>{studentReport.student.district_name}, {studentReport.student.village_name}</span></div>
                    <div><span className="text-slate-500 block">Closing Balance</span><span className="font-mono font-bold text-blue-600">{formatINR(studentReport.financial.balance)}</span></div>
                  </div>
                  <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                    <table className="w-full">
                      <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                        <tr>
                          <th className="py-2 px-3 text-left">Date</th>
                          <th className="py-2 px-3 text-left">Description</th>
                          <th className="py-2 px-3 text-left">Mode</th>
                          <th className="py-2 px-3 text-right">Debit</th>
                          <th className="py-2 px-3 text-right">Credit</th>
                          <th className="py-2 px-3 text-right">Balance</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {studentReport.transactions.map((t: any, i: number) => (
                          <tr key={i}>
                            <td className="py-2 px-3 font-mono">{t.date}</td>
                            <td className="py-2 px-3">{t.title}</td>
                            <td className="py-2 px-3 font-mono">{t.payment_method}</td>
                            <td className="py-2 px-3 text-right font-mono text-rose-600">{t.debit > 0 ? formatINR(t.debit) : '—'}</td>
                            <td className="py-2 px-3 text-right font-mono text-emerald-600">{t.credit > 0 ? formatINR(t.credit) : '—'}</td>
                            <td className="py-2 px-3 text-right font-mono font-bold">{formatINR(t.running_balance)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 23. COMPLETE JOURNEY MASTER REPORT */}
          {section === 'master' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold">Complete Journey Master Report (18 Sections)</h2>
                  <p className="text-xs text-slate-500">Full compiled dossier covering students, classes, districts, tickets, coaches, seats, Khatabook, and audit log.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={masterJourneyId}
                    onChange={(e) => setMasterJourneyId(e.target.value)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                  >
                    {journeys.map((j) => <option key={j.id} value={j.id}>{j.name} ({j.status})</option>)}
                  </select>
                  {masterReport && (
                    <>
                      <button type="button" onClick={handleExportMasterPdf} className="px-3 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold">
                        Download Master PDF
                      </button>
                      <button type="button" onClick={handleExportMasterExcel} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium">
                        Multi-Sheet Excel
                      </button>
                    </>
                  )}
                </div>
              </div>

              {masterReport ? (
                <div className="space-y-4 text-xs">
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4">
                    <div className="font-bold text-sm mb-2">Table of Contents — {masterReport.journey.name}</div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-slate-600 dark:text-slate-300">
                      {[
                        '1. Journey Summary', '2. Student Master List', '3. Course-wise Report',
                        '4. Class-wise Report', '5. District-wise Report', '6. Ticket Register',
                        '7. PNR Register', '8. Coach Passenger List', '9. Seat Allocation Chart',
                        '10. Student Financial Summary', '11. Group Expense Report', '12. Cash Book',
                        '13. Online Payment Book', '14. Income Statement', '15. Expense Statement',
                        '16. Pending Payment Report', '17. Final Financial Summary', '18. Journey Activity Log',
                      ].map((toc) => <div key={toc}>{toc}</div>)}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                      <span className="text-slate-500 block">Students</span>
                      <span className="font-mono font-bold text-base">{masterReport.students.length}</span>
                    </div>
                    <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                      <span className="text-slate-500 block">Tickets / Passengers</span>
                      <span className="font-mono font-bold text-base">{masterReport.passengers.length}</span>
                    </div>
                    <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                      <span className="text-slate-500 block">Total Collected</span>
                      <span className="font-mono font-bold text-base text-emerald-600">{formatINR(masterReport.overview.metrics.totalMoneyCollected)}</span>
                    </div>
                    <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                      <span className="text-slate-500 block">Net Balance</span>
                      <span className="font-mono font-bold text-base">{formatINR(masterReport.overview.metrics.totalRemainingBalance)}</span>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-400">Select a journey to generate the Master Report.</p>
              )}
            </div>
          )}

          {/* 17. RAILWAY REPORT */}
          {section === 'railway' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
                <h2 className="text-sm font-bold flex items-center gap-2">
                  <Train className="w-4 h-4 text-blue-600" />
                  <span>13352 Alappuzha - Dhanbad Express Schedule Report</span>
                </h2>
                <p className="text-xs text-slate-500">
                  Source: {trains13352?.schedule?.source_name} · Effective: {trains13352?.schedule?.effective_date} · Live Running Status: {trains13352?.liveAvailable ? 'Connected' : 'Unavailable (Live key not configured)'}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
                <h2 className="text-sm font-bold">Ranchi → Daltonganj Operating Trains Report</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                      <tr>
                        <th className="py-2 px-3 text-left">Train</th>
                        <th className="py-2 px-3 text-left">Running Days</th>
                        <th className="py-2 px-3 text-left">RNC Dep</th>
                        <th className="py-2 px-3 text-left">DTO Arr</th>
                        <th className="py-2 px-3 text-left">Duration</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {rncDtoTrains.map((t) => (
                        <tr key={t.train_number}>
                          <td className="py-2 px-3 font-semibold">{t.train_number} — {t.train_name}</td>
                          <td className="py-2 px-3 font-mono">{t.running_days.join(', ')}</td>
                          <td className="py-2 px-3 font-mono">{t.ranchi_dep}</td>
                          <td className="py-2 px-3 font-mono">{t.daltonganj_arr}</td>
                          <td className="py-2 px-3 font-mono">{t.rnc_dto_duration}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 24. SAVED REPORT TEMPLATES */}
          {section === 'saved' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h2 className="text-sm font-bold flex items-center gap-2"><Bookmark className="w-4 h-4 text-blue-600" /><span>Saved Report Templates</span></h2>
              {savedTemplates.length === 0 ? (
                <p className="text-xs text-slate-400">No saved templates yet. Create one in Custom Report Builder.</p>
              ) : (
                <div className="space-y-2">
                  {savedTemplates.map((tpl) => (
                    <div key={String(tpl.id)} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-bold">{String(tpl.name)}</div>
                        <div className="text-slate-500 font-mono">Source: {String(tpl.data_source)} · Updated: {String(tpl.updated_at)}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setCustomSource(String(tpl.data_source));
                            try {
                              const cols = JSON.parse(String(tpl.columns_json || '[]'));
                              if (Array.isArray(cols)) setSelectedColumns(cols);
                            } catch {}
                            setSection('custom');
                          }}
                          className="px-3 py-1.5 rounded bg-blue-600 text-white font-semibold"
                        >
                          Run Report
                        </button>
                        {user.is_main_admin && (
                          <button
                            type="button"
                            onClick={() => apiFetch(`/api/reports/templates/${tpl.id}`, { method: 'DELETE' }).then(loadBase)}
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 25. REPORT HISTORY */}
          {section === 'history' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h2 className="text-sm font-bold flex items-center gap-2"><History className="w-4 h-4 text-blue-600" /><span>Generated Report History</span></h2>
              {reportHistory.length === 0 ? (
                <p className="text-xs text-slate-400">No exported reports logged yet. Export any report as PDF, Excel, or CSV to log it here.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                      <tr>
                        <th className="py-2 px-3 text-left">Report ID</th>
                        <th className="py-2 px-3 text-left">Report Name</th>
                        <th className="py-2 px-3 text-left">Format</th>
                        <th className="py-2 px-3 text-left">Generated By</th>
                        <th className="py-2 px-3 text-right">Rows</th>
                        <th className="py-2 px-3 text-right">Generated At</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {reportHistory.map((h) => (
                        <tr key={String(h.id)}>
                          <td className="py-2 px-3 font-mono">{String(h.report_code)}</td>
                          <td className="py-2 px-3 font-medium">{String(h.report_name)}</td>
                          <td className="py-2 px-3 font-mono">{String(h.export_format)}</td>
                          <td className="py-2 px-3">{String(h.generated_by_name)}</td>
                          <td className="py-2 px-3 text-right font-mono">{String(h.row_count)}</td>
                          <td className="py-2 px-3 text-right font-mono text-slate-500">{String(h.generated_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* DYNAMIC DATA TABLE FOR SECTIONS 3-16, 18-22 */}
          {!['overview', 'student', 'master', 'railway', 'saved', 'history'].includes(section) && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
              {section === 'custom' && (
                <div className="no-print space-y-3 pb-3 border-b border-slate-200 dark:border-slate-800 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <div>
                      <label className="block font-medium mb-1">Data Source</label>
                      <select
                        value={customSource}
                        onChange={(e) => { setCustomSource(e.target.value); setSelectedColumns([]); }}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5"
                      >
                        <option value="students">Students</option>
                        <option value="journeys">Journeys</option>
                        <option value="tickets">Tickets &amp; PNR</option>
                        <option value="coaches">Coaches &amp; Seats</option>
                        <option value="khatabook">Khatabook Ledgers</option>
                        <option value="transactions">All Transactions</option>
                        <option value="expenses">Expenses</option>
                        <option value="group_expenses">Group Expenses</option>
                        <option value="payments">Pending Payments</option>
                        <option value="trains">Train Schedules</option>
                        <option value="audit_logs">Administrative Activities</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Sort By</label>
                      <select value={customSortBy} onChange={(e) => setCustomSortBy(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5">
                        <option value="">Default</option>
                        {availableColumns.map((col) => <option key={col} value={col}>{col}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Direction</label>
                      <select value={customSortDir} onChange={(e) => setCustomSortDir(e.target.value as 'asc' | 'desc')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5">
                        <option value="asc">Ascending</option>
                        <option value="desc">Descending</option>
                      </select>
                    </div>
                    {user.is_main_admin && (
                      <div className="flex items-end gap-1.5">
                        <input
                          placeholder="Template name..."
                          value={templateName}
                          onChange={(e) => setTemplateName(e.target.value)}
                          className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5"
                        />
                        <button type="button" onClick={handleSaveTemplate} className="px-3 py-1.5 rounded-lg bg-blue-600 text-white font-semibold shrink-0 flex items-center gap-1">
                          <Save className="w-3.5 h-3.5" />
                          <span>Save</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {availableColumns.length > 0 && (
                    <div>
                      <div className="font-semibold text-slate-500 mb-1">Select Columns:</div>
                      <div className="flex flex-wrap gap-1.5">
                        {availableColumns.map((col) => {
                          const checked = selectedColumns.includes(col);
                          return (
                            <label key={col} className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  if (e.target.checked) setSelectedColumns((p) => [...p, col]);
                                  else setSelectedColumns((p) => p.filter((c) => c !== col));
                                }}
                              />
                              <span>{col}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between text-xs">
                <h2 className="text-sm font-bold">{currentSectionTitle}</h2>
                <span className="font-mono text-slate-500">{customRows.length} record(s)</span>
              </div>

              {customRows.length === 0 ? (
                <p className="text-xs text-slate-400 py-8 text-center">No records match the selected filters.</p>
              ) : (
                <>
                  <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <tr>
                          {effectiveColumns.map((col) => (
                            <th key={col.key} className={`py-2 px-3 font-semibold ${col.isCurrency ? 'text-right' : 'text-left'}`}>
                              {col.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {paginatedRows.map((row, idx) => (
                          <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            {effectiveColumns.map((col) => (
                              <td key={col.key} className={`py-2 px-3 ${col.isCurrency ? 'text-right font-mono tabular-nums font-medium' : 'text-left'}`}>
                                {col.isCurrency ? formatINR(Number(row[col.key] || 0)) : String(row[col.key] ?? '—')}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {customRows.length > 50 && (
                    <div className="no-print flex items-center justify-between text-xs pt-1">
                      <span className="text-slate-500">Page {page} of {Math.ceil(customRows.length / 50)}</span>
                      <div className="flex gap-2">
                        <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1 rounded border disabled:opacity-40">Previous</button>
                        <button type="button" disabled={page * 50 >= customRows.length} onClick={() => setPage((p) => p + 1)} className="px-3 py-1 rounded border disabled:opacity-40">Next</button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
