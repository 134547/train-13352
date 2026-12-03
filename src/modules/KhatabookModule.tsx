import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Calculator,
  Download,
  ExternalLink,
  Plus,
  Printer,
  Trash2,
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

export const KhatabookModule: React.FC<KhatabookModuleProps> = ({ user, meta, calculatorAmount, onNotify }) => {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [studentLedgers, setStudentLedgers] = useState<StudentSummary[]>([]);
  const [summary, setSummary] = useState<Record<string, number>>({});
  const [journeys, setJourneys] = useState<Journey[]>([]);
  const [loading, setLoading] = useState(true);

  const [tab, setTab] = useState<'ledger' | 'students' | 'cash' | 'online'>('ledger');
  const [journeyFilter, setJourneyFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [txType, setTxType] = useState<'INCOME' | 'EXPENSE' | 'REFUND'>('INCOME');
  const [journeyId, setJourneyId] = useState('');
  const [studentId, setStudentId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'UPI' | 'BANK_TRANSFER' | 'OTHER_ONLINE'>('CASH');
  const [referenceNo, setReferenceNo] = useState('');
  const [txDate, setTxDate] = useState(new Date().toISOString().slice(0, 10));
  const [txTime, setTxTime] = useState(new Date().toTimeString().slice(0, 5));
  const [paidBy, setPaidBy] = useState('');
  const [paidTo, setPaidTo] = useState('');
  const [description, setDescription] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);

  const [receiptTx, setReceiptTx] = useState<Transaction | null>(null);
  const [voidTarget, setVoidTarget] = useState<Transaction | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const q = journeyFilter ? `?journeyId=${journeyFilter}` : '';
      const [txRes, jrRes] = await Promise.all([
        apiFetch<{ transactions: Transaction[]; summary: Record<string, number>; studentLedgers: StudentSummary[] }>(`/api/transactions${q}`),
        apiFetch<{ journeys: Journey[] }>('/api/journeys?archived=all'),
      ]);
      setTransactions(txRes.transactions || []);
      setSummary(txRes.summary || {});
      setStudentLedgers(txRes.studentLedgers || []);
      setJourneys(jrRes.journeys || []);
      if (jrRes.journeys?.length && !journeyId) setJourneyId(String(jrRes.journeys[0].id));
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load Khatabook.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [journeyFilter]);

  const filteredTx = useMemo(() => {
    return transactions.filter((t) => {
      if (tab === 'cash' && t.payment_method !== 'CASH') return false;
      if (tab === 'online' && t.payment_method === 'CASH') return false;
      if (typeFilter && t.tx_type !== typeFilter) return false;
      if (categoryFilter && String(t.category_id) !== categoryFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hit = [t.tx_code, t.title, t.student_name, t.reference_no, t.category_name, t.description]
          .some((v) => String(v || '').toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [transactions, tab, typeFilter, categoryFilter, search]);

  const openModal = (type: 'INCOME' | 'EXPENSE' | 'REFUND') => {
    setTxType(type);
    setTitle('');
    setAmount('');
    setReferenceNo('');
    setDescription('');
    setPaidBy('');
    setPaidTo('');
    setReceiptFile(null);
    setTxDate(new Date().toISOString().slice(0, 10));
    setTxTime(new Date().toTimeString().slice(0, 5));
    setModalOpen(true);
  };

  const handleSaveTx = async (e: React.FormEvent) => {
    e.preventDefault();
    const fd = new FormData();
    fd.append('tx_type', txType);
    if (journeyId) fd.append('journey_id', journeyId);
    if (studentId) fd.append('student_id', studentId);
    if (categoryId && txType === 'EXPENSE') fd.append('category_id', categoryId);
    fd.append('title', title);
    fd.append('amount', amount);
    fd.append('payment_method', paymentMethod);
    fd.append('reference_no', referenceNo);
    fd.append('tx_date', txDate);
    fd.append('tx_time', `${txTime}:00`);
    fd.append('paid_by', paidBy);
    fd.append('paid_to', paidTo);
    fd.append('description', description);
    if (receiptFile) fd.append('receipt', receiptFile);

    try {
      await apiFetch('/api/transactions', { method: 'POST', body: fd });
      onNotify('success', 'Khatabook entry recorded.');
      setModalOpen(false);
      await loadData();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save transaction.');
    }
  };

  const handleVoidTx = async () => {
    if (!voidTarget) return;
    try {
      await apiFetch(`/api/transactions/${voidTarget.id}/void`, { method: 'POST' });
      onNotify('success', 'Transaction voided and logged in audit history.');
      setVoidTarget(null);
      await loadData();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Void failed.');
    }
  };

  const exportCols = [
    { key: 'tx_date', label: 'Date' },
    { key: 'tx_code', label: 'Ref ID' },
    { key: 'tx_type', label: 'Type' },
    { key: 'title', label: 'Description' },
    { key: 'student_name', label: 'Student' },
    { key: 'category_name', label: 'Category' },
    { key: 'payment_method', label: 'Mode' },
    { key: 'amount', label: 'Amount', isCurrency: true },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Digital Khatabook Accounting</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Student deposits, personal expenses, Cash Book, Online UPI/Bank ledger, and printable receipts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportToPdf({ title: 'Khatabook Financial Statement', columns: exportCols, rows: filteredTx as unknown as Record<string, unknown>[], includeSignature: true, fileName: 'Khatabook_Ledger' })}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={() => exportToExcel({ fileName: 'Khatabook_Ledger', reportName: 'Khatabook Statement', sheets: [{ name: 'Transactions', columns: exportCols, rows: filteredTx as unknown as Record<string, unknown>[] }] })}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
          >
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={() => exportToCsv({ fileName: 'Khatabook_Ledger', reportName: 'Khatabook CSV', columns: exportCols, rows: filteredTx as unknown as Record<string, unknown>[] })}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
          >
            <span>CSV</span>
          </button>

          {user.is_main_admin && (
            <>
              <button
                type="button"
                onClick={() => openModal('INCOME')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 text-white px-3.5 py-2 text-xs font-semibold hover:bg-emerald-700"
              >
                <ArrowDownLeft className="w-3.5 h-3.5" />
                <span>Money Received</span>
              </button>
              <button
                type="button"
                onClick={() => openModal('EXPENSE')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 text-white px-3.5 py-2 text-xs font-semibold hover:bg-rose-700"
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
                <span>Add Expense</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Khatabook Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <span className="text-xs text-slate-500">Total Collected</span>
          <div className="text-lg font-bold font-mono text-emerald-600 mt-1">{formatINR(summary.totalMoneyCollected)}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Cash {formatINR(summary.totalCashReceived)} · Online {formatINR(summary.totalOnlinePayments)}</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <span className="text-xs text-slate-500">Total Expenses</span>
          <div className="text-lg font-bold font-mono text-rose-600 mt-1">{formatINR(summary.totalJourneyExpenses)}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Personal {formatINR(summary.totalPersonalExpenses)} · Group {formatINR(summary.totalGroupExpenses)}</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <span className="text-xs text-slate-500">Cash Balance</span>
          <div className="text-lg font-bold font-mono text-slate-900 dark:text-white mt-1">{formatINR(summary.cashBalance)}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Physical Cash in Hand</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <span className="text-xs text-slate-500">Online / Bank Balance</span>
          <div className="text-lg font-bold font-mono text-blue-600 dark:text-blue-400 mt-1">{formatINR(summary.onlineBalance)}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">UPI &amp; Bank Transfers</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <span className="text-xs text-slate-500">Pending From Students</span>
          <div className="text-lg font-bold font-mono text-amber-600 mt-1">{formatINR(summary.totalPendingPayments)}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Net Balance: {formatINR(summary.totalRemainingBalance)}</div>
        </div>
      </div>

      {/* Tabs & Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 w-fit">
          {[
            { id: 'ledger', label: 'All Transactions' },
            { id: 'students', label: 'Student Ledgers' },
            { id: 'cash', label: 'Cash Book' },
            { id: 'online', label: 'Online Book' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                tab === t.id ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search description, ref, student..."
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5"
          />
          <select value={journeyFilter} onChange={(e) => setJourneyFilter(e.target.value)} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5">
            <option value="">All Journeys</option>
            {journeys.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}
          </select>
          {tab !== 'students' && (
            <>
              <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5">
                <option value="">All Types</option>
                <option value="INCOME">Income</option>
                <option value="EXPENSE">Expense</option>
                <option value="REFUND">Refund</option>
              </select>
              <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5">
                <option value="">All Categories</option>
                {meta.expenseCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </>
          )}
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="h-48 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
      ) : tab === 'students' ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2.5 px-3 text-left">Student</th>
                  <th className="py-2.5 px-3 text-right">Opening</th>
                  <th className="py-2.5 px-3 text-right">Received</th>
                  <th className="py-2.5 px-3 text-right">Personal Exp</th>
                  <th className="py-2.5 px-3 text-right">Group Share</th>
                  <th className="py-2.5 px-3 text-right">Refunds</th>
                  <th className="py-2.5 px-3 text-right">Closing Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {studentLedgers
                  .filter((s) => !search || s.full_name.toLowerCase().includes(search.toLowerCase()))
                  .map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-3 font-medium">{s.full_name} <span className="text-slate-400 font-mono">({s.class_name || s.student_uid})</span></td>
                      <td className="py-2.5 px-3 text-right font-mono">{formatINR(s.opening_balance)}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-emerald-600">{formatINR(s.total_received)}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-rose-600">{formatINR(s.personal_expenses)}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-amber-600">{formatINR(s.group_expenses)}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{formatINR(s.total_refunds)}</td>
                      <td className={`py-2.5 px-3 text-right font-mono font-bold ${s.balance < 0 ? 'text-red-600' : 'text-emerald-700 dark:text-emerald-400'}`}>
                        {formatINR(s.balance)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : filteredTx.length === 0 ? (
        <EmptyState
          icon={<Plus className="w-5 h-5" />}
          title="No transactions found"
          description="Record money received from students or expenses paid to build the Khatabook ledger."
          actionLabel={user.is_main_admin ? 'Record Entry' : undefined}
          onAction={user.is_main_admin ? () => openModal('INCOME') : undefined}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2.5 px-3 text-left">Date &amp; Time</th>
                  <th className="py-2.5 px-3 text-left">Ref ID</th>
                  <th className="py-2.5 px-3 text-left">Description &amp; Student</th>
                  <th className="py-2.5 px-3 text-left">Category</th>
                  <th className="py-2.5 px-3 text-left">Mode</th>
                  <th className="py-2.5 px-3 text-right">Amount</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTx.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-3 font-mono text-slate-500 whitespace-nowrap">{t.tx_date} {t.tx_time?.slice(0, 5)}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-300">{t.tx_code}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-900 dark:text-white">{t.title}</div>
                      <div className="text-[11px] text-slate-500">
                        {t.student_name ? `${t.student_name} · ` : ''}{t.journey_name || ''}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-500">{t.category_name || (t.tx_type === 'INCOME' ? 'Deposit' : '—')}</td>
                    <td className="py-2.5 px-3 font-mono">{t.payment_method}</td>
                    <td className={`py-2.5 px-3 text-right font-mono font-bold whitespace-nowrap ${t.tx_type === 'INCOME' ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {t.tx_type === 'INCOME' ? '+' : '-'}{formatINR(t.amount)}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button type="button" onClick={() => setReceiptTx(t)} className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-blue-600" title="Receipt">
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        {t.receipt_path && (
                          <a href={getAuthFileUrl(t.receipt_path) || '#'} target="_blank" rel="noreferrer" className="p-1.5 rounded hover:bg-slate-100 text-slate-600" title="Attachment">
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                        {user.is_main_admin && !t.group_expense_id && (
                          <button type="button" onClick={() => setVoidTarget(t)} className="p-1.5 rounded hover:bg-red-50 text-red-600" title="Void Transaction">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Transaction Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl my-8">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold">
                {txType === 'INCOME' ? 'Record Money Received' : txType === 'EXPENSE' ? 'Record Expense' : 'Record Refund'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)}><X className="w-4 h-4 text-slate-400" /></button>
            </div>
            <form onSubmit={handleSaveTx} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2 flex gap-2">
                {(['INCOME', 'EXPENSE', 'REFUND'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTxType(t)}
                    className={`flex-1 py-2 rounded-lg font-semibold border ${txType === t ? 'bg-slate-900 text-white border-slate-900' : 'border-slate-300 dark:border-slate-700'}`}
                  >
                    {t === 'INCOME' ? 'Money Received' : t === 'EXPENSE' ? 'Expense' : 'Refund'}
                  </button>
                ))}
              </div>
              <div>
                <label className="block font-medium mb-1">Journey</label>
                <select value={journeyId} onChange={(e) => setJourneyId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  <option value="">General / No Journey</option>
                  {journeys.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Student</label>
                <select value={studentId} onChange={(e) => setStudentId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  <option value="">General Journey Entry</option>
                  {studentLedgers.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.student_uid})</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium mb-1">Title / Description *</label>
                <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Ticket Advance Deposit" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Amount (₹) *</label>
                <div className="flex gap-1.5">
                  <input type="number" step="0.01" min="1" required value={amount} onChange={(e) => setAmount(e.target.value)} className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
                  {calculatorAmount && (
                    <button
                      type="button"
                      onClick={() => setAmount(calculatorAmount)}
                      title={`Paste ${calculatorAmount} from Calculator`}
                      className="px-2 rounded-lg border border-blue-300 text-blue-600 hover:bg-blue-50 flex items-center gap-1"
                    >
                      <Calculator className="w-3.5 h-3.5" />
                      <span className="font-mono">{calculatorAmount}</span>
                    </button>
                  )}
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Payment Method *</label>
                <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="OTHER_ONLINE">Other Online Payment</option>
                </select>
              </div>
              {txType === 'EXPENSE' && (
                <div>
                  <label className="block font-medium mb-1">Expense Category</label>
                  <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                    <option value="">Select Category</option>
                    {meta.expenseCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
              )}
              <div>
                <label className="block font-medium mb-1">Reference / UTR No.</label>
                <input value={referenceNo} onChange={(e) => setReferenceNo(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
              </div>
              <div>
                <label className="block font-medium mb-1">Date *</label>
                <input type="date" required value={txDate} onChange={(e) => setTxDate(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Time *</label>
                <input type="time" required value={txTime} onChange={(e) => setTxTime(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Paid By</label>
                <input value={paidBy} onChange={(e) => setPaidBy(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Paid To / Received By</label>
                <input value={paidTo} onChange={(e) => setPaidTo(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium mb-1">Receipt / Screenshot (optional)</label>
                <input type="file" accept=".pdf,image/*" onChange={(e) => setReceiptFile(e.target.files?.[0] || null)} className="w-full" />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded-lg bg-blue-600 text-white font-semibold">Save Transaction</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Receipt Modal */}
      {receiptTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4">
            <div className="flex justify-between items-start border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <div className="text-xs font-bold text-blue-600">DHIU JHARKHAND JOURNEY WING</div>
                <h3 className="text-base font-bold">Official Khatabook Receipt</h3>
              </div>
              <button type="button" onClick={() => setReceiptTx(null)} className="no-print"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between"><span className="text-slate-500">Receipt No:</span><span className="font-mono font-bold">{receiptTx.tx_code}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Date &amp; Time:</span><span className="font-mono">{receiptTx.tx_date} {receiptTx.tx_time}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Student:</span><span className="font-semibold">{receiptTx.student_name || 'Journey Account'}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Type:</span><span className="font-semibold">{receiptTx.tx_type}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Payment Mode:</span><span className="font-mono">{receiptTx.payment_method}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Description:</span><span className="font-medium text-right max-w-[200px]">{receiptTx.title}</span></div>
              <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-sm font-bold">
                <span>Amount</span>
                <span className="font-mono">{formatINR(receiptTx.amount)}</span>
              </div>
            </div>
            <div className="no-print flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => exportToPdf({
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
                })}
                className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold"
              >
                Download PDF
              </button>
              <button type="button" onClick={() => window.print()} className="px-3 py-1.5 rounded-lg border text-xs font-medium">Print</button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(voidTarget)}
        title="Void Transaction"
        description={`Void "${voidTarget?.title}" (${formatINR(voidTarget?.amount)})? The action will be recorded in the permanent audit log.`}
        confirmLabel="Void Entry"
        onConfirm={handleVoidTx}
        onCancel={() => setVoidTarget(null)}
      />
    </div>
  );
};
