import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Bell,
  BookOpen,
  Calculator,
  Calendar,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileText,
  IndianRupee,
  MessageCircle,
  Phone,
  Printer,
  Search,
  Send,
  Smartphone,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch, formatINR, getAuthFileUrl } from '../lib/api';
import { exportToCsv, exportToExcel, exportToPdf } from '../lib/exportEngine';
import { ConfirmDialog, EmptyState } from '../components/UiPrimitives';
import type { AuthUser, Journey, MetaPayload, StudentSummary, Transaction } from '../types';

interface KhatabookModuleProps {
  user: AuthUser;
  meta: MetaPayload;
  calculatorAmount: string;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

const AVATAR_PALETTE = [
  'bg-blue-600',
  'bg-emerald-600',
  'bg-indigo-600',
  'bg-amber-600',
  'bg-rose-600',
  'bg-teal-600',
  'bg-violet-600',
  'bg-cyan-600',
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getAvatarColor(id: number): string {
  return AVATAR_PALETTE[Math.abs(id) % AVATAR_PALETTE.length];
}

function formatReadableDate(dateStr: string | null | undefined): string {
  if (!dateStr) return 'No entries yet';
  const d = new Date(`${dateStr.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  if (dateStr.slice(0, 10) === today) return 'Today';
  if (dateStr.slice(0, 10) === yesterday) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatShortTime(timeStr: string | null | undefined): string {
  if (!timeStr) return '';
  const [hStr, mStr] = timeStr.split(':');
  const h = Number(hStr);
  if (!Number.isFinite(h)) return timeStr.slice(0, 5);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${(mStr || '00').slice(0, 2)} ${ampm}`;
}

function sanitizePhone(phone: string | null | undefined): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

function evalSafeAmount(expr: string): number | null {
  const cleaned = expr.replace(/,/g, '').trim();
  if (!cleaned) return null;
  if (/^\d+(\.\d+)?$/.test(cleaned)) return Number(cleaned);
  // Allow simple + and - chains like 500+250-100 just like Khatabook's inline amount bar
  if (/^[\d.+\-\s]+$/.test(cleaned)) {
    const tokens = cleaned.replace(/\s+/g, '').match(/[+-]?\d+(\.\d+)?/g);
    if (!tokens) return null;
    const sum = tokens.reduce((acc, tok) => acc + Number(tok), 0);
    return Number.isFinite(sum) && sum > 0 ? Math.round(sum * 100) / 100 : null;
  }
  return null;
}

export const KhatabookModule: React.FC<KhatabookModuleProps> = ({
  user,
  meta,
  calculatorAmount,
  onNotify,
}) => {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [studentLedgers, setStudentLedgers] = useState<StudentSummary[]>([]);
  const [summary, setSummary] = useState<Record<string, number>>({});
  const [journeys, setJourneys] = useState<Journey[]>([]);
  const [loading, setLoading] = useState(true);

  // Main Khatabook navigation & filters
  const [tab, setTab] = useState<'parties' | 'cashbook' | 'online' | 'daybook'>('parties');
  const [journeyFilter, setJourneyFilter] = useState('');
  const [partyFilter, setPartyFilter] = useState<'all' | 'get' | 'give' | 'settled'>('all');
  const [partySort, setPartySort] = useState<'amount' | 'recent' | 'name'>('amount');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');

  // Selected party (student) for Passbook Chat View
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);

  // Khatabook Report Sheet state
  const [reportOpen, setReportOpen] = useState(false);
  const [reportStartDate, setReportStartDate] = useState('');
  const [reportEndDate, setReportEndDate] = useState('');

  // Quick Entry Bottom Sheet state (You Gave / You Got / Refund)
  const [modalOpen, setModalOpen] = useState(false);
  const [txType, setTxType] = useState<'INCOME' | 'EXPENSE' | 'REFUND'>('INCOME');
  const [journeyId, setJourneyId] = useState('');
  const [studentId, setStudentId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [title, setTitle] = useState('');
  const [amountExpr, setAmountExpr] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'UPI' | 'BANK_TRANSFER' | 'OTHER_ONLINE'>('CASH');
  const [referenceNo, setReferenceNo] = useState('');
  const [txDate, setTxDate] = useState(new Date().toISOString().slice(0, 10));
  const [txTime, setTxTime] = useState(new Date().toTimeString().slice(0, 5));
  const [paidBy, setPaidBy] = useState('');
  const [paidTo, setPaidTo] = useState('');
  const [description, setDescription] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [showMoreFields, setShowMoreFields] = useState(false);
  const [saving, setSaving] = useState(false);

  // Entry Detail / Printable Receipt & Void Dialog
  const [receiptTx, setReceiptTx] = useState<Transaction | null>(null);
  const [voidTarget, setVoidTarget] = useState<Transaction | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const q = journeyFilter ? `?journeyId=${journeyFilter}` : '';
      const [txRes, jrRes] = await Promise.all([
        apiFetch<{
          transactions: Transaction[];
          summary: Record<string, number>;
          studentLedgers: StudentSummary[];
        }>(`/api/transactions${q}`),
        apiFetch<{ journeys: Journey[] }>('/api/journeys?archived=all'),
      ]);
      setTransactions(txRes.transactions || []);
      setSummary(txRes.summary || {});
      setStudentLedgers(txRes.studentLedgers || []);
      setJourneys(jrRes.journeys || []);
      if (jrRes.journeys?.length && !journeyId) {
        setJourneyId(String(jrRes.journeys[0].id));
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load Khatabook.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [journeyFilter]);

  const activeJourneyName = useMemo(() => {
    if (!journeyFilter) return 'All Journey Books';
    return journeys.find((j) => String(j.id) === journeyFilter)?.name || 'Selected Journey';
  }, [journeyFilter, journeys]);

  // Iconic Khatabook Totals:
  // balance < 0 => Student owes coordinator => "You will get" (Green)
  // balance > 0 => Coordinator holds student advance => "You will give" (Red)
  const khataHeadline = useMemo(() => {
    let youWillGet = 0;
    let youWillGive = 0;
    let getCount = 0;
    let giveCount = 0;
    let settledCount = 0;

    for (const s of studentLedgers) {
      const bal = Number(s.balance || 0);
      if (bal < -0.01) {
        youWillGet += Math.abs(bal);
        getCount++;
      } else if (bal > 0.01) {
        youWillGive += bal;
        giveCount++;
      } else {
        settledCount++;
      }
    }

    return { youWillGet, youWillGive, getCount, giveCount, settledCount };
  }, [studentLedgers]);

  // Filtered & sorted Parties list
  const filteredParties = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = studentLedgers.filter((s) => {
      const bal = Number(s.balance || 0);
      if (partyFilter === 'get' && bal >= -0.01) return false;
      if (partyFilter === 'give' && bal <= 0.01) return false;
      if (partyFilter === 'settled' && Math.abs(bal) > 0.01) return false;
      if (q) {
        return [s.full_name, s.student_uid, s.class_name, s.phone, s.district_name].some((v) =>
          String(v || '').toLowerCase().includes(q)
        );
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (partySort === 'name') return a.full_name.localeCompare(b.full_name);
      if (partySort === 'recent') {
        return String(b.last_payment_date || '').localeCompare(String(a.last_payment_date || ''));
      }
      return Math.abs(b.balance || 0) - Math.abs(a.balance || 0);
    });
  }, [studentLedgers, partyFilter, partySort, search]);

  const selectedStudent = useMemo(
    () => studentLedgers.find((s) => s.id === selectedStudentId) || null,
    [studentLedgers, selectedStudentId]
  );

  // Student passbook entries with chronological running balance (just like Khatabook!)
  const studentPassbook = useMemo(() => {
    if (!selectedStudent) return [] as Array<Transaction & { runningBalance: number }>;
    const studentTxs = transactions
      .filter((t) => t.student_id === selectedStudent.id)
      .sort((a, b) => {
        const cmpDate = a.tx_date.localeCompare(b.tx_date);
        if (cmpDate !== 0) return cmpDate;
        const cmpTime = (a.tx_time || '').localeCompare(b.tx_time || '');
        if (cmpTime !== 0) return cmpTime;
        return a.id - b.id;
      });

    let running = Number(selectedStudent.opening_balance || 0);
    const withRunning = studentTxs.map((t) => {
      if (t.tx_type === 'INCOME') running += Number(t.amount || 0);
      else running -= Number(t.amount || 0);
      return { ...t, runningBalance: Math.round(running * 100) / 100 };
    });

    // Show newest on top (Khatabook style) while keeping exact running balance after each entry
    return withRunning.reverse();
  }, [selectedStudent, transactions]);

  // Group student passbook by date
  const groupedStudentPassbook = useMemo(() => {
    const groups: Array<{ date: string; items: Array<Transaction & { runningBalance: number }> }> = [];
    const map = new Map<string, Array<Transaction & { runningBalance: number }>>();
    for (const item of studentPassbook) {
      const d = item.tx_date || 'Unknown';
      if (!map.has(d)) {
        const arr: Array<Transaction & { runningBalance: number }> = [];
        map.set(d, arr);
        groups.push({ date: d, items: arr });
      }
      map.get(d)!.push(item);
    }
    return groups;
  }, [studentPassbook]);

  // Cashbook / Online / Daybook filtered entries
  const filteredTx = useMemo(() => {
    return transactions.filter((t) => {
      if (tab === 'cashbook' && t.payment_method !== 'CASH') return false;
      if (tab === 'online' && t.payment_method === 'CASH') return false;
      if (typeFilter && t.tx_type !== typeFilter) return false;
      if (categoryFilter && String(t.category_id) !== categoryFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hit = [t.tx_code, t.title, t.student_name, t.reference_no, t.category_name, t.description].some((v) =>
          String(v || '').toLowerCase().includes(q)
        );
        if (!hit) return false;
      }
      return true;
    });
  }, [transactions, tab, typeFilter, categoryFilter, search]);

  // Today's Cashbook / Online totals
  const todayStats = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    let cashInToday = 0;
    let cashOutToday = 0;
    let onlineInToday = 0;
    let onlineOutToday = 0;

    for (const t of transactions) {
      if (t.tx_date !== today) continue;
      const amt = Number(t.amount || 0);
      if (t.payment_method === 'CASH') {
        if (t.tx_type === 'INCOME') cashInToday += amt;
        else cashOutToday += amt;
      } else {
        if (t.tx_type === 'INCOME') onlineInToday += amt;
        else onlineOutToday += amt;
      }
    }
    return { cashInToday, cashOutToday, onlineInToday, onlineOutToday };
  }, [transactions]);

  // Filtered entries for the Khatabook Report drawer
  const reportTx = useMemo(() => {
    return transactions.filter((t) => {
      if (reportStartDate && t.tx_date < reportStartDate) return false;
      if (reportEndDate && t.tx_date > reportEndDate) return false;
      return true;
    });
  }, [transactions, reportStartDate, reportEndDate]);

  const reportTotals = useMemo(() => {
    let totalGot = 0;
    let totalGave = 0;
    for (const t of reportTx) {
      if (t.tx_type === 'INCOME') totalGot += Number(t.amount || 0);
      else totalGave += Number(t.amount || 0);
    }
    return { totalGot, totalGave, net: totalGot - totalGave };
  }, [reportTx]);

  const openEntrySheet = (
    type: 'INCOME' | 'EXPENSE' | 'REFUND',
    opts?: {
      presetStudentId?: number | null;
      presetPaymentMethod?: 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'OTHER_ONLINE';
      presetAmount?: string;
      presetTitle?: string;
    }
  ) => {
    setTxType(type);
    setStudentId(
      opts?.presetStudentId !== undefined
        ? opts.presetStudentId
          ? String(opts.presetStudentId)
          : ''
        : selectedStudentId
        ? String(selectedStudentId)
        : ''
    );
    setPaymentMethod(opts?.presetPaymentMethod || (tab === 'online' ? 'UPI' : 'CASH'));
    setAmountExpr(opts?.presetAmount || '');
    setTitle(opts?.presetTitle || '');
    setCategoryId('');
    setReferenceNo('');
    setDescription('');
    setPaidBy('');
    setPaidTo('');
    setReceiptFile(null);
    setShowMoreFields(false);
    setTxDate(new Date().toISOString().slice(0, 10));
    setTxTime(new Date().toTimeString().slice(0, 5));
    setModalOpen(true);
  };

  const handleSaveTx = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = evalSafeAmount(amountExpr);
    if (!numericAmount || numericAmount <= 0) {
      onNotify('error', 'Please enter a valid positive amount.');
      return;
    }

    const finalTitle =
      title.trim() ||
      (txType === 'INCOME'
        ? 'Payment Received (You Got)'
        : txType === 'REFUND'
        ? 'Balance Refund'
        : meta.expenseCategories.find((c) => String(c.id) === categoryId)?.name || 'Expense Paid (You Gave)');

    const fd = new FormData();
    fd.append('tx_type', txType);
    if (journeyId) fd.append('journey_id', journeyId);
    if (studentId) fd.append('student_id', studentId);
    if (categoryId && txType === 'EXPENSE') fd.append('category_id', categoryId);
    fd.append('title', finalTitle);
    fd.append('amount', String(numericAmount));
    fd.append('payment_method', paymentMethod);
    fd.append('reference_no', referenceNo);
    fd.append('tx_date', txDate);
    fd.append('tx_time', `${txTime}:00`);
    fd.append('paid_by', paidBy);
    fd.append('paid_to', paidTo);
    fd.append('description', description);
    if (receiptFile) fd.append('receipt', receiptFile);

    setSaving(true);
    try {
      await apiFetch('/api/transactions', { method: 'POST', body: fd });
      onNotify(
        'success',
        txType === 'INCOME'
          ? `You Got ${formatINR(numericAmount)} saved!`
          : `You Gave ${formatINR(numericAmount)} saved!`
      );
      setModalOpen(false);
      await loadData();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save transaction.');
    } finally {
      setSaving(false);
    }
  };

  const handleVoidTx = async () => {
    if (!voidTarget) return;
    try {
      await apiFetch(`/api/transactions/${voidTarget.id}/void`, { method: 'POST' });
      onNotify('success', 'Entry deleted & recorded in audit history.');
      setVoidTarget(null);
      setReceiptTx(null);
      await loadData();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not void entry.');
    }
  };

  const buildReminderMessage = (s: StudentSummary) => {
    const bal = Number(s.balance || 0);
    const statusLine =
      bal < 0
        ? `Pending Due (Aapko Dena Hai): *${formatINR(Math.abs(bal))}*`
        : bal > 0
        ? `Advance Balance (Jama Hai): *${formatINR(bal)}*`
        : `Account Settled: *₹0*`;

    return [
      `Assalamu Alaikum ${s.full_name},`,
      `*DHIU Jharkhand Journey Khatabook* (${activeJourneyName})`,
      ``,
      `• Total Deposited (You Got): ${formatINR(s.total_received)}`,
      `• Personal Expense: ${formatINR(s.personal_expenses)}`,
      `• Group Share: ${formatINR(s.group_expenses)}`,
      s.total_refunds > 0 ? `• Refunded: ${formatINR(s.total_refunds)}` : null,
      ``,
      statusLine,
      bal < 0 ? `Please clear your remaining journey balance at the earliest. JazakAllah Khair.` : `JazakAllah Khair.`,
    ]
      .filter((line) => line !== null)
      .join('\n');
  };

  const handleCopyReminder = async (s: StudentSummary) => {
    try {
      await navigator.clipboard.writeText(buildReminderMessage(s));
      setCopiedId(s.id);
      onNotify('success', `Khatabook reminder copied for ${s.full_name}`);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      onNotify('error', 'Clipboard permission denied.');
    }
  };

  const exportCols = [
    { key: 'tx_date', label: 'Date' },
    { key: 'tx_code', label: 'Ref ID' },
    { key: 'tx_type', label: 'Type' },
    { key: 'title', label: 'Particulars' },
    { key: 'student_name', label: 'Party / Student' },
    { key: 'category_name', label: 'Category' },
    { key: 'payment_method', label: 'Mode' },
    { key: 'amount', label: 'Amount', isCurrency: true },
  ];

  const exportStudentPdf = (s: StudentSummary) => {
    const rows = studentPassbook.map((t) => ({
      tx_date: `${t.tx_date} ${formatShortTime(t.tx_time)}`,
      title: t.title,
      payment_method: t.payment_method,
      gave: t.tx_type !== 'INCOME' ? t.amount : '',
      got: t.tx_type === 'INCOME' ? t.amount : '',
      runningBalance: t.runningBalance,
    }));
    exportToPdf({
      title: `Khatabook Statement — ${s.full_name} (${s.class_name || s.student_uid})`,
      journeyName: activeJourneyName,
      orientation: 'portrait',
      columns: [
        { key: 'tx_date', label: 'Date & Time' },
        { key: 'title', label: 'Details' },
        { key: 'payment_method', label: 'Mode' },
        { key: 'gave', label: 'You Gave', isCurrency: true },
        { key: 'got', label: 'You Got', isCurrency: true },
        { key: 'runningBalance', label: 'Balance', isCurrency: true },
      ],
      rows: rows as unknown as Record<string, unknown>[],
      includeSignature: true,
      fileName: `Khata_${s.full_name.replace(/\s+/g, '_')}`,
      reportType: 'Khatabook Student Statement',
    });
  };

  const evaluatedPreview = evalSafeAmount(amountExpr);

  // Reusable Student Passbook Panel (Full screen on mobile when selected, Right pane on desktop)
  const renderPassbookPanel = (student: StudentSummary) => {
    const bal = Number(student.balance || 0);
    const isGet = bal < -0.01;
    const isGive = bal > 0.01;
    const phoneDigits = sanitizePhone(student.whatsapp || student.phone);
    const reminderText = encodeURIComponent(buildReminderMessage(student));
    const waHref = phoneDigits
      ? `https://wa.me/${phoneDigits}?text=${reminderText}`
      : `https://wa.me/?text=${reminderText}`;
    const smsHref = student.phone ? `sms:${student.phone}?body=${reminderText}` : `sms:?body=${reminderText}`;

    return (
      <div className="flex flex-col rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm min-h-[540px] lg:min-h-[640px]">
        {/* Khatabook Blue Customer Passbook Header */}
        <div className="bg-[#0B2D71] dark:bg-[#0B1938] text-white px-3.5 py-3 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setSelectedStudentId(null)}
                aria-label="Back to parties list"
                className="lg:hidden w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 active:scale-95"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              {student.photo_path ? (
                <img
                  src={getAuthFileUrl(student.photo_path) || ''}
                  alt=""
                  className="w-10 h-10 rounded-full object-cover border-2 border-white/30 shrink-0"
                />
              ) : (
                <div className={`w-10 h-10 rounded-full ${getAvatarColor(student.id)} text-white font-bold text-xs flex items-center justify-center border-2 border-white/25 shrink-0`}>
                  {getInitials(student.full_name)}
                </div>
              )}
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold truncate leading-tight">{student.full_name}</h2>
                <div className="text-[11px] text-blue-200 truncate">
                  {student.class_name || student.student_uid}
                  {student.phone ? ` · ${student.phone}` : ''}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {student.phone && (
                <a
                  href={`tel:${student.phone}`}
                  aria-label="Call student"
                  className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center"
                >
                  <Phone className="w-4 h-4" />
                </a>
              )}
              <button
                type="button"
                onClick={() => setSelectedStudentId(null)}
                aria-label="Close passbook"
                className="hidden lg:flex w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Net Balance Highlight Banner */}
          <div className="rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-white p-3 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {isGet ? 'You will get (Pending Due)' : isGive ? 'You will give (Advance Left)' : 'Account Settled'}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                  Got {formatINR(student.total_received)} · Spent {formatINR(student.personal_expenses + student.group_expenses)}
                  {student.group_expenses > 0 ? ` (incl. Group ${formatINR(student.group_expenses)})` : ''}
                </div>
              </div>
              <div
                className={`text-lg sm:text-xl font-extrabold font-mono tabular-nums shrink-0 ${
                  isGet
                    ? 'text-[#00875A] dark:text-emerald-400'
                    : isGive
                    ? 'text-[#D92D20] dark:text-rose-400'
                    : 'text-slate-500'
                }`}
              >
                {formatINR(Math.abs(bal))}
              </div>
            </div>
          </div>

          {/* Khatabook 4-Button Toolbar: Report · WhatsApp · SMS · Copy */}
          <div className="grid grid-cols-4 gap-1.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => exportStudentPdf(student)}
              className="min-h-[40px] rounded-xl bg-white/10 hover:bg-white/20 flex flex-col items-center justify-center gap-0.5 py-1.5 active:scale-95"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Report</span>
            </button>
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[40px] rounded-xl bg-emerald-500/25 hover:bg-emerald-500/35 text-emerald-100 flex flex-col items-center justify-center gap-0.5 py-1.5 active:scale-95"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>WhatsApp</span>
            </a>
            <a
              href={smsHref}
              className="min-h-[40px] rounded-xl bg-white/10 hover:bg-white/20 flex flex-col items-center justify-center gap-0.5 py-1.5 active:scale-95"
            >
              <Send className="w-3.5 h-3.5" />
              <span>SMS</span>
            </a>
            <button
              type="button"
              onClick={() => handleCopyReminder(student)}
              className="min-h-[40px] rounded-xl bg-white/10 hover:bg-white/20 flex flex-col items-center justify-center gap-0.5 py-1.5 active:scale-95"
            >
              {copiedId === student.id ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedId === student.id ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>

        {/* Iconic Khatabook Passbook Column Header */}
        <div className="grid grid-cols-12 px-3.5 py-2 bg-slate-100 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-500">
          <div className="col-span-6">Entries</div>
          <div className="col-span-3 text-right text-[#D92D20] dark:text-rose-400">You Gave</div>
          <div className="col-span-3 text-right text-[#00875A] dark:text-emerald-400">You Got</div>
        </div>

        {/* Scrollable Date-Grouped Passbook Entries */}
        <div className="flex-1 overflow-y-auto bg-[#F4F6FA] dark:bg-slate-950/60 p-3 space-y-3 max-h-[480px]">
          {groupedStudentPassbook.length === 0 ? (
            <div className="py-12 text-center space-y-1.5">
              <BookOpen className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
              <div className="text-sm font-bold text-slate-700 dark:text-slate-300">No entries yet for {student.full_name}</div>
              <p className="text-xs text-slate-500">
                {user.is_main_admin
                  ? 'Tap YOU GAVE or YOU GOT below to add the first Khatabook entry.'
                  : 'Sign in as Admin to record new Khatabook entries.'}
              </p>
            </div>
          ) : (
            groupedStudentPassbook.map((grp) => (
              <div key={grp.date} className="space-y-2">
                <div className="flex justify-center">
                  <span className="px-3 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[10px] font-bold text-slate-500 dark:text-slate-400 shadow-2xs">
                    {formatReadableDate(grp.date)}
                  </span>
                </div>

                {grp.items.map((tx) => {
                  const isGot = tx.tx_type === 'INCOME';
                  return (
                    <button
                      key={tx.id}
                      type="button"
                      onClick={() => setReceiptTx(tx)}
                      className="w-full text-left grid grid-cols-12 items-stretch rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-2xs hover:border-blue-400 active:scale-[0.99] transition-all"
                    >
                      <div className="col-span-6 p-2.5 pr-2 min-w-0 flex flex-col justify-between">
                        <div>
                          <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {tx.title}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1 mt-0.5">
                            <span className="font-mono">{formatShortTime(tx.tx_time)}</span>
                            <span>·</span>
                            <span className="font-mono font-semibold">{tx.payment_method}</span>
                            {tx.receipt_path && <Camera className="w-3 h-3 text-blue-500" />}
                          </div>
                        </div>
                        <div className="mt-1.5 text-[10px] font-mono font-semibold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800/80 rounded px-1.5 py-0.5 w-fit tabular-nums">
                          Bal. {formatINR(tx.runningBalance)}
                        </div>
                      </div>

                      {/* YOU GAVE (Red Cell) */}
                      <div className={`col-span-3 p-2.5 flex items-center justify-end font-mono text-xs sm:text-sm font-extrabold tabular-nums ${
                        !isGot
                          ? 'bg-rose-50/90 dark:bg-rose-950/35 text-[#D92D20] dark:text-rose-400'
                          : 'bg-rose-50/20 dark:bg-rose-950/10 text-transparent select-none'
                      }`}>
                        {!isGot ? formatINR(tx.amount) : '—'}
                      </div>

                      {/* YOU GOT (Green Cell) */}
                      <div className={`col-span-3 p-2.5 flex items-center justify-end font-mono text-xs sm:text-sm font-extrabold tabular-nums ${
                        isGot
                          ? 'bg-emerald-50/90 dark:bg-emerald-950/35 text-[#00875A] dark:text-emerald-400'
                          : 'bg-emerald-50/20 dark:bg-emerald-950/10 text-transparent select-none'
                      }`}>
                        {isGot ? formatINR(tx.amount) : '—'}
                      </div>
                    </button>
                  );
                })}
              </div>
            ))
          )}

          {student.group_expenses > 0 && (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/50 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200 flex items-center justify-between">
              <span>Shared Group Expense Allocation</span>
              <span className="font-mono font-bold tabular-nums">{formatINR(student.group_expenses)}</span>
            </div>
          )}
        </div>

        {/* Sticky Khatabook Dual CTA Bar: YOU GAVE (Red) | YOU GOT (Green) */}
        <div className="p-3 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800">
          {user.is_main_admin ? (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => openEntrySheet('EXPENSE', { presetStudentId: student.id })}
                className="min-h-[48px] rounded-xl bg-[#D92D20] hover:bg-red-700 text-white font-extrabold text-xs sm:text-sm tracking-wide flex items-center justify-center gap-1.5 shadow-sm active:scale-[0.98] transition-all"
              >
                <span>YOU GAVE</span>
                <IndianRupee className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  openEntrySheet('INCOME', {
                    presetStudentId: student.id,
                    presetAmount: isGet ? String(Math.round(Math.abs(bal))) : '',
                  })
                }
                className="min-h-[48px] rounded-xl bg-[#00875A] hover:bg-emerald-700 text-white font-extrabold text-xs sm:text-sm tracking-wide flex items-center justify-center gap-1.5 shadow-sm active:scale-[0.98] transition-all"
              >
                <span>YOU GOT</span>
                <IndianRupee className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="text-center text-xs text-slate-500 py-1">
              Sign in as Admin to add <strong>YOU GAVE</strong> / <strong>YOU GOT</strong> entries.
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* AUTHENTIC KHATABOOK TOP HEADER + OVERLAPPING TWO-HALF SUMMARY CARD */}
      <div className="rounded-3xl overflow-hidden shadow-sm border border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900">
        {/* Top Royal Khatabook Blue Bar */}
        <div className="bg-[#0B2D71] dark:bg-[#0B1938] text-white px-4 sm:px-5 pt-4 pb-12">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <BookOpen className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider text-blue-200">
                  DHIU Digital Khatabook
                </div>
                <div className="relative inline-flex items-center">
                  <select
                    value={journeyFilter}
                    onChange={(e) => setJourneyFilter(e.target.value)}
                    aria-label="Select Journey Khata Book"
                    className="appearance-none bg-transparent text-white font-extrabold text-sm sm:text-base pr-6 py-0.5 focus:outline-none cursor-pointer truncate max-w-[220px] sm:max-w-[320px]"
                  >
                    <option value="" className="text-slate-900">All Journey Books</option>
                    {journeys.map((j) => (
                      <option key={j.id} value={j.id} className="text-slate-900">
                        {j.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-blue-200 pointer-events-none -ml-5" />
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setReportOpen(true)}
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 px-3 py-1.5 text-xs font-semibold text-white active:scale-95"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Report</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  exportToPdf({
                    title: `Khatabook Statement — ${activeJourneyName}`,
                    columns: exportCols,
                    rows: transactions as unknown as Record<string, unknown>[],
                    includeSignature: true,
                    fileName: 'Khatabook_Ledger',
                  })
                }
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-white/15 hover:bg-white/25 px-2.5 py-1.5 text-xs font-semibold text-white active:scale-95"
                title="Download PDF"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">PDF</span>
              </button>
            </div>
          </div>
        </div>

        {/* Overlapping Iconic Khatabook White Summary Card */}
        <div className="-mt-8 mx-3 sm:mx-5 mb-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-md overflow-hidden">
          <div className="grid grid-cols-2 divide-x divide-slate-200 dark:divide-slate-800">
            <button
              type="button"
              onClick={() => {
                setTab('parties');
                setPartyFilter(partyFilter === 'give' ? 'all' : 'give');
              }}
              className="p-3.5 sm:p-4 text-center hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
            >
              <div className="text-lg sm:text-2xl font-extrabold font-mono tabular-nums text-[#D92D20] dark:text-rose-400">
                {formatINR(khataHeadline.youWillGive)}
              </div>
              <div className="text-[11px] sm:text-xs font-semibold text-slate-600 dark:text-slate-300 mt-0.5">
                You will give
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                {khataHeadline.giveCount} advance balance
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setTab('parties');
                setPartyFilter(partyFilter === 'get' ? 'all' : 'get');
              }}
              className="p-3.5 sm:p-4 text-center hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
            >
              <div className="text-lg sm:text-2xl font-extrabold font-mono tabular-nums text-[#00875A] dark:text-emerald-400">
                {formatINR(khataHeadline.youWillGet)}
              </div>
              <div className="text-[11px] sm:text-xs font-semibold text-slate-600 dark:text-slate-300 mt-0.5">
                You will get
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                {khataHeadline.getCount} pending due
              </div>
            </button>
          </div>

          {/* Mini Cash + Online Balance Bar + VIEW REPORT Strip */}
          <div className="grid grid-cols-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/70 text-[11px] divide-x divide-slate-200/70 dark:divide-slate-800">
            <button
              type="button"
              onClick={() => setTab('cashbook')}
              className="py-2 px-2 text-center hover:bg-slate-100 dark:hover:bg-slate-900"
            >
              <span className="text-slate-500 block text-[10px]">Cash in Hand</span>
              <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                {formatINR(summary.cashBalance)}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setTab('online')}
              className="py-2 px-2 text-center hover:bg-slate-100 dark:hover:bg-slate-900"
            >
              <span className="text-slate-500 block text-[10px]">Online / UPI</span>
              <span className="font-mono font-bold tabular-nums text-blue-600 dark:text-blue-400">
                {formatINR(summary.onlineBalance)}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setReportOpen(true)}
              className="py-2 px-2 flex items-center justify-center gap-0.5 font-extrabold text-[#0B2D71] dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40"
            >
              <span>VIEW REPORT</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Khatabook 4-Tab Bar: Parties · Cashbook · Online · All Entries */}
        <div className="px-3 sm:px-5 pb-3">
          <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
            {[
              { id: 'parties', label: 'Parties', icon: Users },
              { id: 'cashbook', label: 'Cashbook', icon: Wallet },
              { id: 'online', label: 'Online', icon: Smartphone },
              { id: 'daybook', label: 'Daybook', icon: Calendar },
            ].map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id as typeof tab)}
                  className={`min-h-[40px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                    active
                      ? 'bg-[#0B2D71] dark:bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* MAIN CONTENT BY TAB */}
      {loading ? (
        <div className="h-56 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
      ) : tab === 'parties' ? (
        /* TAB 1: KHATABOOK PARTIES (STUDENTS) + LIVE INDIVIDUAL PASSBOOK */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Parties List (hidden on mobile when a student passbook is open) */}
          <div className={`${selectedStudent ? 'hidden lg:block' : 'block'} lg:col-span-5 space-y-3`}>
            {/* Search + Filter Chips */}
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2.5 shadow-xs">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search student / party..."
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs"
                  />
                </div>
                <select
                  value={partySort}
                  onChange={(e) => setPartySort(e.target.value as typeof partySort)}
                  aria-label="Sort parties"
                  className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs font-medium"
                >
                  <option value="amount">High Bal</option>
                  <option value="recent">Recent</option>
                  <option value="name">A – Z</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {[
                  { id: 'all', label: `All (${studentLedgers.length})` },
                  { id: 'get', label: `You'll Get (${khataHeadline.getCount})` },
                  { id: 'give', label: `You'll Give (${khataHeadline.giveCount})` },
                  { id: 'settled', label: `Settled (${khataHeadline.settledCount})` },
                ].map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setPartyFilter(chip.id as typeof partyFilter)}
                    className={`shrink-0 px-3 py-1.5 rounded-xl text-[11px] font-bold transition-colors ${
                      partyFilter === chip.id
                        ? 'bg-[#0B2D71] dark:bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Khatabook Parties Scrollable Feed */}
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs divide-y divide-slate-100 dark:divide-slate-800 max-h-[600px] overflow-y-auto">
              {filteredParties.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No students match this filter.
                </div>
              ) : (
                filteredParties.map((s) => {
                  const bal = Number(s.balance || 0);
                  const isGet = bal < -0.01;
                  const isGive = bal > 0.01;
                  const isSelected = selectedStudentId === s.id;
                  const phoneDigits = sanitizePhone(s.whatsapp || s.phone);
                  const waHref = phoneDigits
                    ? `https://wa.me/${phoneDigits}?text=${encodeURIComponent(buildReminderMessage(s))}`
                    : `https://wa.me/?text=${encodeURIComponent(buildReminderMessage(s))}`;

                  return (
                    <div
                      key={s.id}
                      onClick={() => setSelectedStudentId(s.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedStudentId(s.id);
                        }
                      }}
                      className={`px-3.5 py-3 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-blue-50/90 dark:bg-blue-950/40'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40 active:bg-slate-100 dark:active:bg-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {s.photo_path ? (
                          <img
                            src={getAuthFileUrl(s.photo_path) || ''}
                            alt=""
                            className="w-11 h-11 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                          />
                        ) : (
                          <div className={`w-11 h-11 rounded-full ${getAvatarColor(s.id)} text-white font-bold text-xs flex items-center justify-center shrink-0`}>
                            {getInitials(s.full_name)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {s.full_name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {s.class_name || s.student_uid} · {formatReadableDate(s.last_payment_date)}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div
                          className={`text-sm sm:text-base font-extrabold font-mono tabular-nums ${
                            isGet
                              ? 'text-[#00875A] dark:text-emerald-400'
                              : isGive
                              ? 'text-[#D92D20] dark:text-rose-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {formatINR(Math.abs(bal))}
                        </div>
                        <div className="flex items-center justify-end gap-1.5 mt-0.5">
                          <span className="text-[10px] font-semibold text-slate-400 uppercase">
                            {isGet ? "You'll Get" : isGive ? "You'll Give" : 'Settled'}
                          </span>
                          {isGet && (
                            <a
                              href={waHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-0.5 text-[10px] font-extrabold text-[#0B2D71] dark:text-blue-400 hover:underline"
                            >
                              <Bell className="w-2.5 h-2.5" />
                              <span>REMIND</span>
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Quick General Entry CTA bar on Mobile Parties List */}
            {user.is_main_admin && (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => openEntrySheet('EXPENSE', { presetStudentId: null })}
                  className="min-h-[46px] rounded-2xl bg-[#D92D20] hover:bg-red-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-sm active:scale-[0.98]"
                >
                  <ArrowUpRight className="w-4 h-4" />
                  <span>YOU GAVE ₹</span>
                </button>
                <button
                  type="button"
                  onClick={() => openEntrySheet('INCOME', { presetStudentId: null })}
                  className="min-h-[46px] rounded-2xl bg-[#00875A] hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-sm active:scale-[0.98]"
                >
                  <ArrowDownLeft className="w-4 h-4" />
                  <span>YOU GOT ₹</span>
                </button>
              </div>
            )}
          </div>

          {/* Right Pane (Desktop) / Full-Screen Passbook (Mobile when student tapped) */}
          <div className={`${selectedStudent ? 'block' : 'hidden lg:block'} lg:col-span-7`}>
            {selectedStudent ? (
              renderPassbookPanel(selectedStudent)
            ) : (
              <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-10 text-center flex flex-col items-center justify-center min-h-[520px] space-y-3">
                <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-[#0B2D71] dark:text-blue-400 flex items-center justify-center">
                  <BookOpen className="w-7 h-7" />
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Select any Student to open their Khatabook
                </h3>
                <p className="text-xs text-slate-500 max-w-sm leading-relaxed">
                  View their complete date-wise passbook with running balance, record instant <strong>YOU GAVE ₹</strong> / <strong>YOU GOT ₹</strong> entries, send WhatsApp or SMS reminders, and download PDF statements.
                </p>
              </div>
            )}
          </div>
        </div>
      ) : tab === 'cashbook' || tab === 'online' ? (
        /* TAB 2 & 3: KHATABOOK CASHBOOK & ONLINE/UPI BOOK */
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs">
              <div className="text-xs text-slate-500">
                {tab === 'cashbook' ? 'Total Cash in Hand' : 'Total Online / UPI Balance'}
              </div>
              <div className="text-xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                {formatINR(tab === 'cashbook' ? summary.cashBalance : summary.onlineBalance)}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {tab === 'cashbook' ? 'Physical cash register' : 'UPI, Bank Transfer & Digital'}
              </div>
            </div>

            <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 shadow-xs">
              <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                Today&apos;s {tab === 'cashbook' ? 'Cash IN' : 'Online IN'}
              </div>
              <div className="text-xl font-extrabold font-mono tabular-nums text-[#00875A] dark:text-emerald-400 mt-1">
                +{formatINR(tab === 'cashbook' ? todayStats.cashInToday : todayStats.onlineInToday)}
              </div>
              <div className="text-[11px] text-emerald-700/70 dark:text-emerald-300/70 mt-0.5">
                Received today
              </div>
            </div>

            <div className="rounded-2xl border border-rose-200/80 dark:border-rose-900/50 bg-rose-50/70 dark:bg-rose-950/30 p-4 shadow-xs">
              <div className="text-xs font-semibold text-rose-700 dark:text-rose-400">
                Today&apos;s {tab === 'cashbook' ? 'Cash OUT' : 'Online OUT'}
              </div>
              <div className="text-xl font-extrabold font-mono tabular-nums text-[#D92D20] dark:text-rose-400 mt-1">
                -{formatINR(tab === 'cashbook' ? todayStats.cashOutToday : todayStats.onlineOutToday)}
              </div>
              <div className="text-[11px] text-rose-700/70 dark:text-rose-300/70 mt-0.5">
                Paid / spent today
              </div>
            </div>
          </div>

          {user.is_main_admin && (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() =>
                  openEntrySheet('EXPENSE', {
                    presetStudentId: null,
                    presetPaymentMethod: tab === 'cashbook' ? 'CASH' : 'UPI',
                  })
                }
                className="min-h-[48px] rounded-2xl bg-[#D92D20] hover:bg-red-700 text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-sm active:scale-[0.98]"
              >
                <ArrowUpRight className="w-4 h-4" />
                <span>OUT ({tab === 'cashbook' ? 'Cash' : 'Online'}) ₹</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  openEntrySheet('INCOME', {
                    presetStudentId: null,
                    presetPaymentMethod: tab === 'cashbook' ? 'CASH' : 'UPI',
                  })
                }
                className="min-h-[48px] rounded-2xl bg-[#00875A] hover:bg-emerald-700 text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-sm active:scale-[0.98]"
              >
                <ArrowDownLeft className="w-4 h-4" />
                <span>IN ({tab === 'cashbook' ? 'Cash' : 'Online'}) ₹</span>
              </button>
            </div>
          )}

          {/* Dual-column Cashbook / Online Book Feed */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
            <div className="grid grid-cols-12 px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              <div className="col-span-6">Entry Details</div>
              <div className="col-span-3 text-right text-[#D92D20] dark:text-rose-400">OUT</div>
              <div className="col-span-3 text-right text-[#00875A] dark:text-emerald-400">IN</div>
            </div>

            {filteredTx.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No {tab === 'cashbook' ? 'cash' : 'online'} entries recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTx.map((tx) => {
                  const isIn = tx.tx_type === 'INCOME';
                  return (
                    <button
                      key={tx.id}
                      type="button"
                      onClick={() => setReceiptTx(tx)}
                      className="w-full text-left grid grid-cols-12 items-center hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="col-span-6 px-4 py-3 min-w-0">
                        <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                          {tx.title}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          {tx.student_name ? `${tx.student_name} · ` : ''}
                          <span className="font-mono">{tx.tx_date} {formatShortTime(tx.tx_time)}</span>
                          {tx.reference_no ? ` · UTR ${tx.reference_no}` : ''}
                        </div>
                      </div>
                      <div className={`col-span-3 px-3 py-3 text-right font-mono text-xs sm:text-sm font-extrabold tabular-nums ${!isIn ? 'text-[#D92D20] dark:text-rose-400 bg-rose-50/50 dark:bg-rose-950/20' : 'text-transparent select-none'}`}>
                        {!isIn ? formatINR(tx.amount) : '—'}
                      </div>
                      <div className={`col-span-3 px-3 py-3 text-right font-mono text-xs sm:text-sm font-extrabold tabular-nums ${isIn ? 'text-[#00875A] dark:text-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/20' : 'text-transparent select-none'}`}>
                        {isIn ? formatINR(tx.amount) : '—'}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* TAB 4: FULL DAYBOOK / ALL ENTRIES */
        <div className="space-y-3">
          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs shadow-xs">
            <div className="col-span-2 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, student, UTR, ref..."
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-1.5"
              />
            </div>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5"
            >
              <option value="">All Types</option>
              <option value="INCOME">You Got (Income)</option>
              <option value="EXPENSE">You Gave (Expense)</option>
              <option value="REFUND">Refund</option>
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5"
            >
              <option value="">All Categories</option>
              {meta.expenseCategories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          {filteredTx.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="w-5 h-5" />}
              title="No transactions found"
              description="Record You Got or You Gave entries to build your digital Khatabook."
              actionLabel={user.is_main_admin ? 'Record Entry' : undefined}
              onAction={user.is_main_admin ? () => openEntrySheet('INCOME', { presetStudentId: null }) : undefined}
            />
          ) : (
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
              <div className="grid grid-cols-12 px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <div className="col-span-6">Date · Particulars</div>
                <div className="col-span-3 text-right text-[#D92D20] dark:text-rose-400">You Gave</div>
                <div className="col-span-3 text-right text-[#00875A] dark:text-emerald-400">You Got</div>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTx.map((t) => {
                  const isGot = t.tx_type === 'INCOME';
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setReceiptTx(t)}
                      className="w-full text-left grid grid-cols-12 items-center hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="col-span-6 px-4 py-3 min-w-0">
                        <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                          {t.title}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          {t.student_name ? `${t.student_name} · ` : ''}
                          <span className="font-mono">{t.tx_date}</span> · {t.payment_method}
                          {t.category_name ? ` · ${t.category_name}` : ''}
                        </div>
                      </div>
                      <div className={`col-span-3 px-3 py-3 text-right font-mono text-xs sm:text-sm font-extrabold tabular-nums ${!isGot ? 'text-[#D92D20] dark:text-rose-400 bg-rose-50/50 dark:bg-rose-950/20' : 'text-transparent select-none'}`}>
                        {!isGot ? formatINR(t.amount) : '—'}
                      </div>
                      <div className={`col-span-3 px-3 py-3 text-right font-mono text-xs sm:text-sm font-extrabold tabular-nums ${isGot ? 'text-[#00875A] dark:text-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/20' : 'text-transparent select-none'}`}>
                        {isGot ? formatINR(t.amount) : '—'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* KHATABOOK QUICK ENTRY BOTTOM SHEET (YOU GAVE / YOU GOT / REFUND) */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs sm:p-4 animate-fade-fast"
          onClick={() => !saving && setModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border-t sm:border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pb-safe shadow-2xl max-h-[92vh] overflow-y-auto animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Color-coded Khatabook Top Entry Strip */}
            <div
              className={`px-5 pt-3 pb-4 text-white rounded-t-3xl sm:rounded-t-2xl ${
                txType === 'INCOME'
                  ? 'bg-[#00875A]'
                  : txType === 'EXPENSE'
                  ? 'bg-[#D92D20]'
                  : 'bg-[#0B2D71]'
              }`}
            >
              <div className="sm:hidden w-10 h-1 rounded-full bg-white/40 mx-auto mb-2.5" />
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-extrabold">
                    {txType === 'INCOME'
                      ? 'You Got ₹ (Money Received)'
                      : txType === 'EXPENSE'
                      ? 'You Gave ₹ (Expense / Paid)'
                      : 'Record Balance Refund'}
                  </h2>
                  <p className="text-[11px] text-white/80">
                    {studentId
                      ? studentLedgers.find((s) => String(s.id) === studentId)?.full_name || 'Selected Student'
                      : 'General Journey Account'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  aria-label="Close"
                  className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Type Switcher Pills */}
              <div className="grid grid-cols-3 gap-1.5 mt-3 bg-black/15 p-1 rounded-xl text-xs font-bold">
                {(
                  [
                    { id: 'EXPENSE', label: 'You Gave ₹' },
                    { id: 'INCOME', label: 'You Got ₹' },
                    { id: 'REFUND', label: 'Refund' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTxType(item.id)}
                    className={`min-h-[34px] rounded-lg transition-colors ${
                      txType === item.id ? 'bg-white text-slate-900 shadow-xs' : 'text-white/85 hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleSaveTx} className="p-5 space-y-3.5 text-xs">
              {/* Big Khatabook Amount Input (Supports inline 500+250 expressions!) */}
              <div className="space-y-2">
                <div
                  className={`flex items-center gap-2 rounded-2xl border-2 px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 ${
                    txType === 'INCOME'
                      ? 'border-emerald-500/60 focus-within:border-[#00875A]'
                      : txType === 'EXPENSE'
                      ? 'border-rose-500/60 focus-within:border-[#D92D20]'
                      : 'border-blue-500/60 focus-within:border-blue-600'
                  }`}
                >
                  <span
                    className={`text-2xl font-extrabold ${
                      txType === 'INCOME'
                        ? 'text-[#00875A]'
                        : txType === 'EXPENSE'
                        ? 'text-[#D92D20]'
                        : 'text-blue-600'
                    }`}
                  >
                    ₹
                  </span>
                  <input
                    required
                    inputMode="decimal"
                    value={amountExpr}
                    onChange={(e) => setAmountExpr(e.target.value)}
                    placeholder="Enter amount (e.g. 500 or 350+150)"
                    autoFocus
                    className="w-full bg-transparent text-2xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none placeholder:text-sm placeholder:font-sans placeholder:font-normal placeholder:text-slate-400"
                  />
                  {evaluatedPreview !== null && /[+-]/.test(amountExpr) && (
                    <span className="text-xs font-mono font-bold text-slate-500 shrink-0">
                      = {formatINR(evaluatedPreview)}
                    </span>
                  )}
                </div>

                {/* Quick Amount Chips + Calculator Paste */}
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {[100, 200, 500, 1000, 2000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => {
                        const cur = evalSafeAmount(amountExpr) || 0;
                        setAmountExpr(String(cur + amt));
                      }}
                      className="shrink-0 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-mono font-bold text-[11px] text-slate-700 dark:text-slate-200"
                    >
                      +₹{amt}
                    </button>
                  ))}
                  {calculatorAmount && (
                    <button
                      type="button"
                      onClick={() => setAmountExpr(calculatorAmount)}
                      className="shrink-0 px-2.5 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 font-mono font-bold text-[11px] inline-flex items-center gap-1"
                    >
                      <Calculator className="w-3 h-3" />
                      <span>₹{calculatorAmount}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Payment Mode Quick Segmented Buttons */}
              <div className="grid grid-cols-4 gap-1.5">
                {(
                  [
                    { id: 'CASH', label: 'Cash' },
                    { id: 'UPI', label: 'UPI' },
                    { id: 'BANK_TRANSFER', label: 'Bank' },
                    { id: 'OTHER_ONLINE', label: 'Online' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaymentMethod(m.id)}
                    className={`min-h-[38px] rounded-xl border text-xs font-bold transition-colors ${
                      paymentMethod === m.id
                        ? 'border-[#0B2D71] bg-[#0B2D71] dark:border-blue-600 dark:bg-blue-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {/* Details / Particulars */}
              <div>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Enter details (Items, ticket fare, food, advance...)"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-xs"
                />
              </div>

              {/* Quick Expense Categories when YOU GAVE */}
              {txType === 'EXPENSE' && meta.expenseCategories.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {meta.expenseCategories.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setCategoryId(String(c.id));
                        if (!title.trim()) setTitle(c.name);
                      }}
                      className={`shrink-0 px-3 py-1.5 rounded-xl text-[11px] font-semibold border transition-colors ${
                        categoryId === String(c.id)
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
              )}

              {/* Party & Journey Selectors */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Student / Party</label>
                  <select
                    value={studentId}
                    onChange={(e) => setStudentId(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2"
                  >
                    <option value="">General Journey Entry</option>
                    {studentLedgers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.full_name} ({s.class_name || s.student_uid})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Journey Book</label>
                  <select
                    value={journeyId}
                    onChange={(e) => setJourneyId(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2"
                  >
                    <option value="">General / No Journey</option>
                    {journeys.map((j) => (
                      <option key={j.id} value={j.id}>{j.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Date + Attach Bill Row (Just like Khatabook!) */}
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="date"
                  required
                  value={txDate}
                  onChange={(e) => setTxDate(e.target.value)}
                  className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono"
                />
                <label className="min-h-[42px] rounded-xl border border-dashed border-blue-400 dark:border-blue-700 bg-blue-50/60 dark:bg-blue-950/30 px-3 py-2 flex items-center justify-center gap-1.5 text-blue-700 dark:text-blue-300 font-bold cursor-pointer truncate">
                  <Camera className="w-4 h-4 shrink-0" />
                  <span className="truncate">{receiptFile ? receiptFile.name : 'Attach Bill'}</span>
                  <input
                    type="file"
                    accept=".pdf,image/*"
                    onChange={(e) => setReceiptFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Collapsible Optional Fields */}
              <div>
                <button
                  type="button"
                  onClick={() => setShowMoreFields((p) => !p)}
                  className="text-[11px] font-bold text-[#0B2D71] dark:text-blue-400 hover:underline flex items-center gap-1"
                >
                  <span>{showMoreFields ? 'Hide extra fields' : '+ Add UTR / Time / Paid By / Notes'}</span>
                </button>
                {showMoreFields && (
                  <div className="grid grid-cols-2 gap-2.5 mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800">
                    <input
                      type="time"
                      value={txTime}
                      onChange={(e) => setTxTime(e.target.value)}
                      className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono"
                    />
                    <input
                      value={referenceNo}
                      onChange={(e) => setReferenceNo(e.target.value)}
                      placeholder="UTR / Reference No."
                      className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono"
                    />
                    <input
                      value={paidBy}
                      onChange={(e) => setPaidBy(e.target.value)}
                      placeholder="Paid By"
                      className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2"
                    />
                    <input
                      value={paidTo}
                      onChange={(e) => setPaidTo(e.target.value)}
                      placeholder="Paid To / Received By"
                      className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2"
                    />
                    <input
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Additional notes..."
                      className="col-span-2 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2"
                    />
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={saving}
                className={`w-full min-h-[48px] rounded-2xl text-white font-extrabold text-sm tracking-wide shadow-sm active:scale-[0.98] transition-all disabled:opacity-60 ${
                  txType === 'INCOME'
                    ? 'bg-[#00875A] hover:bg-emerald-700'
                    : txType === 'EXPENSE'
                    ? 'bg-[#D92D20] hover:bg-red-700'
                    : 'bg-[#0B2D71] hover:bg-blue-800'
                }`}
              >
                {saving ? 'SAVING...' : 'SAVE'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* KHATABOOK VIEW REPORT BOTTOM SHEET / MODAL */}
      {reportOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs sm:p-4 animate-fade-fast"
          onClick={() => setReportOpen(false)}
        >
          <div
            className="w-full sm:max-w-xl rounded-t-3xl sm:rounded-2xl border-t sm:border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 pb-safe shadow-2xl max-h-[90vh] overflow-y-auto space-y-4 animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto -mt-1" />
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Khatabook Statement &amp; Report
                </h3>
                <p className="text-xs text-slate-500">{activeJourneyName} · {reportTx.length} entries</p>
              </div>
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Start Date</label>
                <input
                  type="date"
                  value={reportStartDate}
                  onChange={(e) => setReportStartDate(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">End Date</label>
                <input
                  type="date"
                  value={reportEndDate}
                  onChange={(e) => setReportEndDate(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3">
                <div className="text-[10px] font-semibold text-slate-500">Net Balance</div>
                <div className="text-sm sm:text-base font-extrabold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                  {formatINR(reportTotals.net)}
                </div>
              </div>
              <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-900/50 p-3">
                <div className="text-[10px] font-semibold text-rose-600 dark:text-rose-400">Total You Gave</div>
                <div className="text-sm sm:text-base font-extrabold font-mono tabular-nums text-[#D92D20] dark:text-rose-400 mt-0.5">
                  {formatINR(reportTotals.totalGave)}
                </div>
              </div>
              <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/50 p-3">
                <div className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">Total You Got</div>
                <div className="text-sm sm:text-base font-extrabold font-mono tabular-nums text-[#00875A] dark:text-emerald-400 mt-0.5">
                  {formatINR(reportTotals.totalGot)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1">
              <button
                type="button"
                onClick={() =>
                  exportToPdf({
                    title: `Khatabook Statement — ${activeJourneyName}`,
                    dateRange: reportStartDate || reportEndDate ? `${reportStartDate || 'Start'} to ${reportEndDate || 'Today'}` : undefined,
                    columns: exportCols,
                    rows: reportTx as unknown as Record<string, unknown>[],
                    includeSignature: true,
                    fileName: 'Khatabook_Report',
                  })
                }
                className="min-h-[44px] rounded-xl bg-[#0B2D71] dark:bg-blue-600 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                <span>PDF</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  exportToExcel({
                    fileName: 'Khatabook_Report',
                    reportName: `Khatabook — ${activeJourneyName}`,
                    sheets: [{ name: 'Khatabook', columns: exportCols, rows: reportTx as unknown as Record<string, unknown>[] }],
                  })
                }
                className="min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold"
              >
                Excel
              </button>
              <button
                type="button"
                onClick={() =>
                  exportToCsv({
                    fileName: 'Khatabook_Report',
                    reportName: `Khatabook — ${activeJourneyName}`,
                    columns: exportCols,
                    rows: reportTx as unknown as Record<string, unknown>[],
                  })
                }
                className="min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold"
              >
                CSV
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ENTRY DETAIL & PRINTABLE RECEIPT BOTTOM SHEET */}
      {receiptTx && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs sm:p-4 animate-fade-fast"
          onClick={() => setReceiptTx(null)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border-t sm:border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 pb-safe shadow-2xl space-y-4 animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto -mt-1" />
            <div className="flex justify-between items-start border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <div className="text-[11px] font-bold text-[#0B2D71] dark:text-blue-400">
                  DHIU Jharkhand Khatabook Receipt
                </div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                  {receiptTx.tx_type === 'INCOME' ? 'You Got (Money Received)' : receiptTx.tx_type === 'REFUND' ? 'Refund Entry' : 'You Gave (Expense)'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReceiptTx(null)}
                className="no-print w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-center py-2 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
              <div className="text-[11px] text-slate-500">Entry Amount</div>
              <div
                className={`text-2xl font-extrabold font-mono tabular-nums mt-0.5 ${
                  receiptTx.tx_type === 'INCOME' ? 'text-[#00875A] dark:text-emerald-400' : 'text-[#D92D20] dark:text-rose-400'
                }`}
              >
                {receiptTx.tx_type === 'INCOME' ? '+' : '-'}{formatINR(receiptTx.amount)}
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between"><span className="text-slate-500">Receipt No</span><span className="font-mono font-bold">{receiptTx.tx_code}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Date &amp; Time</span><span className="font-mono">{receiptTx.tx_date} · {formatShortTime(receiptTx.tx_time)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Party / Student</span><span className="font-semibold">{receiptTx.student_name || 'Journey Account'}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Payment Mode</span><span className="font-mono font-semibold">{receiptTx.payment_method}</span></div>
              {receiptTx.reference_no && (
                <div className="flex justify-between"><span className="text-slate-500">UTR / Ref</span><span className="font-mono">{receiptTx.reference_no}</span></div>
              )}
              <div className="flex justify-between gap-4"><span className="text-slate-500 shrink-0">Particulars</span><span className="font-medium text-right">{receiptTx.title}</span></div>
              {receiptTx.description && (
                <div className="flex justify-between gap-4"><span className="text-slate-500 shrink-0">Notes</span><span className="text-right text-slate-600 dark:text-slate-300">{receiptTx.description}</span></div>
              )}
            </div>

            <div className="no-print flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-1.5">
                {receiptTx.receipt_path && (
                  <a
                    href={getAuthFileUrl(receiptTx.receipt_path) || '#'}
                    target="_blank"
                    rel="noreferrer"
                    className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Bill</span>
                  </a>
                )}
                {user.is_main_admin && !receiptTx.group_expense_id && (
                  <button
                    type="button"
                    onClick={() => setVoidTarget(receiptTx)}
                    className="min-h-[40px] px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 text-xs font-bold inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportToPdf({
                      title: `Receipt ${receiptTx.tx_code}`,
                      orientation: 'portrait',
                      columns: [
                        { key: 'tx_code', label: 'Receipt ID' },
                        { key: 'tx_date', label: 'Date' },
                        { key: 'student_name', label: 'Student' },
                        { key: 'title', label: 'Particulars' },
                        { key: 'payment_method', label: 'Mode' },
                        { key: 'amount', label: 'Amount', isCurrency: true },
                      ],
                      rows: [receiptTx as unknown as Record<string, unknown>],
                      includeSignature: true,
                      fileName: `Receipt_${receiptTx.tx_code}`,
                    })
                  }
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#0B2D71] dark:bg-blue-600 text-white text-xs font-bold"
                >
                  Download PDF
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(voidTarget)}
        title="Delete Khatabook Entry"
        description={`Delete "${voidTarget?.title}" (${formatINR(voidTarget?.amount)})? This action will be permanently logged in the audit trail.`}
        confirmLabel="Delete Entry"
        onConfirm={handleVoidTx}
        onCancel={() => setVoidTarget(null)}
      />
    </div>
  );
};
