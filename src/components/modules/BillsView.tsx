import React, { useMemo, useState } from 'react';
import { Plus, CheckCircle2, CalendarClock, Pencil, Trash2, Pause, Play } from 'lucide-react';
import { Modal } from '../ui/Modal';
import {
  BILL_FREQUENCIES,
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  daysUntilDate,
  formatMoney,
  formatShortDate,
  getTodayIso,
} from '../../lib/finance-utils';
import type {
  BillFrequency,
  BillStatus,
  CurrencyCode,
  FinancialAccount,
  PaymentMethod,
  RecurringBillRecord,
} from '../../types/finance';

interface BillsViewProps {
  currency: CurrencyCode;
  bills: RecurringBillRecord[];
  accounts: FinancialAccount[];
  onSaveBill: (input: {
    id?: string;
    title: string;
    amount: number;
    category: string;
    frequency: BillFrequency;
    nextDueDate: string;
    accountId: string;
    paymentMethod: PaymentMethod;
    status: BillStatus;
    reminderDays: number;
    autoRemind: boolean;
  }) => Promise<void>;
  onMarkPaid: (bill: RecurringBillRecord, accountId: string) => Promise<void>;
  onDeleteBill: (id: string) => Promise<void>;
}

export function BillsView({
  currency,
  bills,
  accounts,
  onSaveBill,
  onMarkPaid,
  onDeleteBill,
}: BillsViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RecurringBillRecord | null>(null);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Utilities');
  const [frequency, setFrequency] = useState<BillFrequency>('monthly');
  const [nextDueDate, setNextDueDate] = useState(getTodayIso());
  const [accountId, setAccountId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('bank_transfer');
  const [reminderDays, setReminderDays] = useState('5');
  const [autoRemind, setAutoRemind] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [payingId, setPayingId] = useState<string | null>(null);

  const sorted = useMemo(
    () =>
      [...bills].sort((a, b) => {
        if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
        return a.nextDueDate.localeCompare(b.nextDueDate);
      }),
    [bills],
  );

  const monthlyNormalized = useMemo(() => {
    return bills
      .filter((b) => b.status === 'active')
      .reduce((sum, b) => {
        if (b.frequency === 'weekly') return sum + b.amount * 4.333;
        if (b.frequency === 'quarterly') return sum + b.amount / 3;
        if (b.frequency === 'yearly') return sum + b.amount / 12;
        return sum + b.amount;
      }, 0);
  }, [bills]);

  const overdueCount = useMemo(
    () => bills.filter((b) => b.status === 'active' && daysUntilDate(b.nextDueDate) < 0).length,
    [bills],
  );

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setAmount('');
    setCategory('Utilities');
    setFrequency('monthly');
    setNextDueDate(getTodayIso());
    setAccountId(accounts[0]?.id ?? '');
    setPaymentMethod('bank_transfer');
    setReminderDays('5');
    setAutoRemind(true);
    setError('');
    setModalOpen(true);
  };

  const openEdit = (bill: RecurringBillRecord) => {
    setEditing(bill);
    setTitle(bill.title);
    setAmount(String(bill.amount));
    setCategory(bill.category);
    setFrequency(bill.frequency);
    setNextDueDate(bill.nextDueDate);
    setAccountId(bill.accountId || accounts[0]?.id || '');
    setPaymentMethod(bill.paymentMethod);
    setReminderDays(String(bill.reminderDays));
    setAutoRemind(bill.autoRemind);
    setError('');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const numAmt = Number(amount);
    if (!title.trim()) {
      setError('Enter a bill name.');
      return;
    }
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      setError('Enter a valid amount greater than zero.');
      return;
    }
    setSaving(true);
    try {
      await onSaveBill({
        id: editing?.id,
        title: title.trim(),
        amount: numAmt,
        category,
        frequency,
        nextDueDate,
        accountId,
        paymentMethod,
        status: editing?.status ?? 'active',
        reminderDays: Math.max(0, Math.min(30, Number(reminderDays) || 0)),
        autoRemind,
      });
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save recurring bill.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (bill: RecurringBillRecord) => {
    await onSaveBill({
      id: bill.id,
      title: bill.title,
      amount: bill.amount,
      category: bill.category,
      frequency: bill.frequency,
      nextDueDate: bill.nextDueDate,
      accountId: bill.accountId,
      paymentMethod: bill.paymentMethod,
      status: bill.status === 'active' ? 'paused' : 'active',
      reminderDays: bill.reminderDays,
      autoRemind: bill.autoRemind,
    });
  };

  const [payError, setPayError] = useState('');

  const handlePay = async (bill: RecurringBillRecord) => {
    setPayError('');
    setPayingId(bill.id);
    try {
      const targetAccount =
        accounts.find((a) => a.id === bill.accountId)?.id || accounts[0]?.id || '';
      await onMarkPaid(bill, targetAccount);
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Unable to log bill payment.');
    } finally {
      setPayingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-white">Recurring bills</h2>
          <p className="text-sm text-slate-400 mt-1">
            Weekly, monthly, quarterly, and yearly commitments with automatic reminders.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#04120C] text-sm font-semibold cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add Bill
        </button>
      </div>

      {payError && (
        <div role="alert" className="px-4 py-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
          {payError}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-400">Active bills</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-white">
            {bills.filter((b) => b.status === 'active').length}
          </div>
        </div>
        <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-400">Estimated monthly load</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-100">
            {formatMoney(monthlyNormalized, currency)}
          </div>
        </div>
        <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-400">Overdue right now</div>
          <div
            className={`mt-2 text-2xl font-semibold font-mono tabular-nums ${
              overdueCount > 0 ? 'text-rose-400' : 'text-emerald-400'
            }`}
          >
            {overdueCount}
          </div>
        </div>
      </div>

      <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl overflow-hidden">
        {sorted.length === 0 ? (
          <div className="py-14 text-center px-6">
            <p className="text-sm text-slate-400 mb-4">No recurring bills tracked yet.</p>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#04120C] text-sm font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add First Bill
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-800/70">
            {sorted.map((bill) => {
              const days = daysUntilDate(bill.nextDueDate);
              const isOverdue = bill.status === 'active' && days < 0;
              const isDueSoon = bill.status === 'active' && days >= 0 && days <= bill.reminderDays;
              return (
                <div
                  key={bill.id}
                  className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-800/25 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className={`text-sm font-semibold ${bill.status === 'paused' ? 'text-slate-400' : 'text-white'}`}>
                        {bill.title}
                      </h3>
                      <span className="text-xs text-slate-500 capitalize">
                        · {bill.frequency} · {bill.category}
                        {bill.status === 'paused' ? ' · Paused' : ''}
                      </span>
                    </div>
                    <div
                      className={`mt-1 text-xs flex items-center gap-1.5 ${
                        isOverdue ? 'text-rose-400' : isDueSoon ? 'text-amber-300' : 'text-slate-400'
                      }`}
                    >
                      <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Next due {formatShortDate(bill.nextDueDate)}
                        {bill.status === 'active' &&
                          (isOverdue
                            ? ` (overdue by ${Math.abs(days)}d)`
                            : days === 0
                              ? ' (due today)'
                              : ` (in ${days}d)`)}
                        {bill.lastPaidDate ? ` · Last paid ${formatShortDate(bill.lastPaidDate)}` : ''}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono tabular-nums text-base font-semibold text-white mr-1">
                      {formatMoney(bill.amount, currency)}
                    </span>
                    {bill.status === 'active' && (
                      <button
                        type="button"
                        disabled={payingId === bill.id}
                        onClick={() => handlePay(bill)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {payingId === bill.id ? 'Logging...' : 'Mark Paid'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(bill)}
                      className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                      aria-label={bill.status === 'active' ? 'Pause bill' : 'Resume bill'}
                      title={bill.status === 'active' ? 'Pause bill' : 'Resume bill'}
                    >
                      {bill.status === 'active' ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(bill)}
                      className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                      aria-label={`Edit ${bill.title}`}
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteBill(bill.id)}
                      className="p-1.5 rounded-md text-slate-400 hover:text-rose-400 hover:bg-slate-800 cursor-pointer"
                      aria-label={`Delete ${bill.title}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        title={editing ? 'Edit recurring bill' : 'Add recurring bill'}
        description="Marking a bill paid records an expense and advances the next due date automatically."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {error && (
            <div role="alert" className="px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Bill name</label>
            <input
              type="text"
              required
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Internet & Fiber, Apartment Rent"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Amount ({currency})</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white font-mono tabular-nums text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Frequency</label>
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as BillFrequency)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white text-sm focus:border-emerald-500 focus:outline-none"
              >
                {BILL_FREQUENCIES.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Next due date</label>
              <input
                type="date"
                required
                value={nextDueDate}
                onChange={(e) => setNextDueDate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white text-sm focus:border-emerald-500 focus:outline-none"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Default account</label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white text-sm focus:border-emerald-500 focus:outline-none"
              >
                <option value="">Select account</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Payment method</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white text-sm focus:border-emerald-500 focus:outline-none"
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm.value} value={pm.value}>
                    {pm.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4 items-center">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Remind days before</label>
              <input
                type="number"
                min="0"
                max="30"
                value={reminderDays}
                onChange={(e) => setReminderDays(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white font-mono tabular-nums text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <label className="flex items-center gap-2.5 text-sm text-slate-300 pt-4 cursor-pointer">
              <input
                type="checkbox"
                checked={autoRemind}
                onChange={(e) => setAutoRemind(e.target.checked)}
                className="w-4 h-4 accent-emerald-500"
              />
              Enable automatic reminders
            </label>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2.5 rounded-lg text-sm font-medium text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-[#04120C] text-sm font-semibold cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save bill'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
