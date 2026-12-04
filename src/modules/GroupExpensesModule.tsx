import React, { useEffect, useState } from 'react';
import { Calculator, CheckCircle2, Download, Plus, Users, Wallet, X } from 'lucide-react';
import { apiFetch, formatINR } from '../lib/api';
import { exportToPdf } from '../lib/exportEngine';
import { EmptyState } from '../components/UiPrimitives';
import type { AuthUser, Journey, MetaPayload, StudentSummary } from '../types';

interface GroupExpensesModuleProps {
  user: AuthUser;
  meta: MetaPayload;
  calculatorAmount: string;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

interface GroupExpenseRow {
  id: number;
  journey_id: number;
  journey_name: string;
  expense_name: string;
  category_name: string | null;
  total_amount: number;
  allocation_method: 'EQUAL' | 'CUSTOM';
  payment_method: string;
  expense_date: string;
  expense_time: string;
  paid_by: string | null;
  paid_to: string | null;
  members: Array<{
    id: number;
    student_id: number;
    student_uid: string;
    full_name: string;
    class_name: string | null;
    share_amount: number;
    paid_amount: number;
    settlement_status: string;
  }>;
}

export const GroupExpensesModule: React.FC<GroupExpensesModuleProps> = ({ user, meta, calculatorAmount, onNotify }) => {
  const [groupExpenses, setGroupExpenses] = useState<GroupExpenseRow[]>([]);
  const [journeys, setJourneys] = useState<Journey[]>([]);
  const [students, setStudents] = useState<StudentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  const [journeyId, setJourneyId] = useState('');
  const [expenseName, setExpenseName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [allocationMethod, setAllocationMethod] = useState<'EQUAL' | 'CUSTOM'>('EQUAL');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [expenseDate, setExpenseDate] = useState(new Date().toISOString().slice(0, 10));
  const [paidBy, setPaidBy] = useState('');
  const [paidTo, setPaidTo] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [customShares, setCustomShares] = useState<Record<number, string>>({});

  const loadData = async () => {
    setLoading(true);
    try {
      const [ge, jr, st] = await Promise.all([
        apiFetch<{ groupExpenses: GroupExpenseRow[] }>('/api/group-expenses'),
        apiFetch<{ journeys: Journey[] }>('/api/journeys'),
        apiFetch<{ students: StudentSummary[] }>('/api/students'),
      ]);
      setGroupExpenses(ge.groupExpenses || []);
      setJourneys(jr.journeys || []);
      setStudents(st.students || []);
      if (jr.journeys?.length && !journeyId) setJourneyId(String(jr.journeys[0].id));
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load group expenses.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.length === 0) {
      onNotify('error', 'Select at least one participating student.');
      return;
    }
    const members = selectedIds.map((sid) => ({
      student_id: sid,
      share_amount: allocationMethod === 'CUSTOM' ? Number(customShares[sid] || 0) : undefined,
      paid_amount: 0,
    }));

    try {
      await apiFetch('/api/group-expenses', {
        method: 'POST',
        body: JSON.stringify({
          journey_id: Number(journeyId),
          expense_name: expenseName,
          category_id: categoryId ? Number(categoryId) : null,
          total_amount: Number(totalAmount),
          allocation_method: allocationMethod,
          payment_method: paymentMethod,
          expense_date: expenseDate,
          paid_by: paidBy,
          paid_to: paidTo,
          members,
        }),
      });
      onNotify('success', 'Group expense allocated across students without double-counting.');
      setModalOpen(false);
      await loadData();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save group expense.');
    }
  };

  const handleSettleMember = async (memberId: number, shareAmount: number) => {
    try {
      await apiFetch(`/api/group-expenses/${memberId}/settle`, {
        method: 'POST',
        body: JSON.stringify({ paid_amount: shareAmount }),
      });
      onNotify('success', 'Member share marked settled.');
      await loadData();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Settlement failed.');
    }
  };

  const equalPerStudent = selectedIds.length > 0 && Number(totalAmount) > 0
    ? Math.round((Number(totalAmount) / selectedIds.length) * 100) / 100
    : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white tracking-tight">Group Expense Sharing</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Split shared bus, food, water, or luggage expenses equally or by custom shares.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => exportToPdf({
              title: 'Group Expenses Summary Report',
              columns: [
                { key: 'expense_date', label: 'Date' },
                { key: 'expense_name', label: 'Expense Name' },
                { key: 'journey_name', label: 'Journey' },
                { key: 'allocation_method', label: 'Method' },
                { key: 'payment_method', label: 'Mode' },
                { key: 'total_amount', label: 'Total', isCurrency: true },
              ],
              rows: groupExpenses as unknown as Record<string, unknown>[],
              fileName: 'Group_Expenses_Report',
            })}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium active:scale-[0.98]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>

          {user.is_main_admin && (
            <button
              type="button"
              onClick={() => {
                setExpenseName('');
                setTotalAmount('');
                setSelectedIds([]);
                setCustomShares({});
                setModalOpen(true);
              }}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-blue-600 text-white px-4 py-2 text-xs font-semibold hover:bg-blue-800 active:scale-[0.98]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Group Expense</span>
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="h-48 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
      ) : groupExpenses.length === 0 ? (
        <EmptyState
          icon={<Wallet className="w-5 h-5" />}
          title="No group expenses recorded"
          description="Create a shared expense (e.g., charter bus or group meal) and automatically calculate every participating student's share."
          actionLabel={user.is_main_admin ? 'Create Group Expense' : undefined}
          onAction={user.is_main_admin ? () => setModalOpen(true) : undefined}
        />
      ) : (
        <div className="space-y-4">
          {groupExpenses.map((ge) => {
            const settledSum = ge.members.reduce((acc, m) => acc + Number(m.paid_amount || 0), 0);
            const pct = ge.total_amount > 0 ? Math.min(100, Math.round((settledSum / ge.total_amount) * 100)) : 0;

            return (
              <div key={ge.id} className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4 shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {ge.expense_date} · {ge.journey_name} · {ge.allocation_method} · {ge.payment_method}
                    </div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">{ge.expense_name}</h2>
                  </div>
                  <div className="sm:text-right">
                    <div className="text-lg font-mono font-bold tabular-nums text-slate-900 dark:text-white">{formatINR(ge.total_amount)}</div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      Settled: {formatINR(settledSum)} ({pct}%) · {ge.members.length} students
                    </div>
                  </div>
                </div>

                <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${pct}%` }} />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
                  {ge.members.map((m) => (
                    <div key={m.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-950">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-white truncate">{m.full_name}</div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-500">
                          Share {formatINR(m.share_amount)} · Paid {formatINR(m.paid_amount)}
                        </div>
                      </div>
                      {m.settlement_status === 'Settled' ? (
                        <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">Settled</span>
                      ) : user.is_main_admin ? (
                        <button
                          type="button"
                          onClick={() => handleSettleMember(m.id, m.share_amount)}
                          className="min-h-[34px] px-3 py-1.5 rounded-xl bg-blue-600 text-white text-[11px] font-semibold hover:bg-blue-700 active:scale-[0.97] shrink-0"
                        >
                          Settle
                        </button>
                      ) : (
                        <span className="text-[11px] text-amber-600 font-semibold shrink-0">{m.settlement_status}</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Group Expense Bottom Sheet / Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs sm:p-4 animate-fade-fast"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-2xl rounded-t-3xl sm:rounded-2xl border-t sm:border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 pb-safe shadow-2xl max-h-[90vh] overflow-y-auto space-y-4 animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden flex justify-center -mt-1 pb-1">
              <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">New Group Expense Allocation</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="w-9 h-9 flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800"
              >
                <X className="w-4 h-4 text-slate-500 dark:text-slate-300" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Journey *</label>
                  <select required value={journeyId} onChange={(e) => setJourneyId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                    <option value="">Select Journey</option>
                    {journeys.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Expense Name *</label>
                  <input required value={expenseName} onChange={(e) => setExpenseName(e.target.value)} placeholder="e.g. Ranchi Charter Bus" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                </div>
                <div>
                  <label className="block font-medium mb-1">Total Expense Amount (₹) *</label>
                  <div className="flex gap-1.5">
                    <input type="number" step="0.01" min="1" required value={totalAmount} onChange={(e) => setTotalAmount(e.target.value)} className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
                    {calculatorAmount && (
                      <button type="button" onClick={() => setTotalAmount(calculatorAmount)} className="px-2 rounded-lg border border-blue-300 text-blue-600 flex items-center gap-1">
                        <Calculator className="w-3.5 h-3.5" />
                        <span>{calculatorAmount}</span>
                      </button>
                    )}
                  </div>
                </div>
                <div>
                  <label className="block font-medium mb-1">Allocation Method</label>
                  <select value={allocationMethod} onChange={(e) => setAllocationMethod(e.target.value as 'EQUAL' | 'CUSTOM')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                    <option value="EQUAL">Equal Division</option>
                    <option value="CUSTOM">Custom Individual Share</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Category</label>
                  <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                    <option value="">Select Category</option>
                    {meta.expenseCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Payment Mode</label>
                  <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                    <option value="CASH">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                    <option value="OTHER_ONLINE">Other Online</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Date</label>
                  <input type="date" value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                </div>
                <div>
                  <label className="block font-medium mb-1">Paid To</label>
                  <input value={paidTo} onChange={(e) => setPaidTo(e.target.value)} placeholder="Vendor / Driver" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-blue-600" />
                    <span>Participating Students ({selectedIds.length} selected{allocationMethod === 'EQUAL' && equalPerStudent > 0 ? ` · ${formatINR(equalPerStudent)}/student` : ''})</span>
                  </span>
                  <button type="button" onClick={() => setSelectedIds(students.map((s) => s.id))} className="text-blue-600 hover:underline">Select All</button>
                </div>
                <div className="max-h-48 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
                  {students.map((st) => {
                    const checked = selectedIds.includes(st.id);
                    return (
                      <div key={st.id} className="flex items-center justify-between px-3 py-2">
                        <label className="flex items-center gap-2 cursor-pointer flex-1">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              if (e.target.checked) setSelectedIds((p) => [...p, st.id]);
                              else setSelectedIds((p) => p.filter((x) => x !== st.id));
                            }}
                          />
                          <span className="font-medium">{st.full_name}</span>
                          <span className="text-slate-400 font-mono">({st.class_name || st.student_uid})</span>
                        </label>
                        {checked && allocationMethod === 'CUSTOM' && (
                          <input
                            type="number"
                            placeholder="Share ₹"
                            value={customShares[st.id] || ''}
                            onChange={(e) => setCustomShares((p) => ({ ...p, [st.id]: e.target.value }))}
                            className="w-24 rounded border border-slate-300 dark:border-slate-700 px-2 py-1 font-mono"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="flex-1 sm:flex-none min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 font-semibold">Cancel</button>
                <button type="submit" className="flex-1 sm:flex-none min-h-[44px] inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 text-white font-semibold active:scale-[0.98]">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Save &amp; Allocate</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
