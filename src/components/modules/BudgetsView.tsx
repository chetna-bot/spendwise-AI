import React, { useMemo, useState } from 'react';
import { Plus, AlertTriangle, CheckCircle2, Pencil, Trash2 } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { EXPENSE_CATEGORIES, formatMoney, formatMonthLabel } from '../../lib/finance-utils';
import type { BudgetRecord, CurrencyCode, TransactionRecord } from '../../types/finance';

interface BudgetsViewProps {
  currency: CurrencyCode;
  selectedMonth: string;
  budgets: BudgetRecord[];
  transactions: TransactionRecord[];
  onSaveBudget: (input: {
    id?: string;
    category: string;
    month: string;
    limitAmount: number;
    alertThreshold: number;
  }) => Promise<void>;
  onDeleteBudget: (id: string) => Promise<void>;
}

export function BudgetsView({
  currency,
  selectedMonth,
  budgets,
  transactions,
  onSaveBudget,
  onDeleteBudget,
}: BudgetsViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BudgetRecord | null>(null);
  const [category, setCategory] = useState(EXPENSE_CATEGORIES[1]);
  const [limitAmount, setLimitAmount] = useState('');
  const [alertThreshold, setAlertThreshold] = useState('80');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const monthBudgets = useMemo(() => {
    const monthTxns = transactions.filter((t) => t.type === 'expense' && t.date.startsWith(selectedMonth));
    return budgets
      .filter((b) => b.month === selectedMonth)
      .map((b) => {
        const spent = monthTxns
          .filter((t) => t.category === b.category)
          .reduce((s, t) => s + t.amount, 0);
        const pct = b.limitAmount > 0 ? (spent / b.limitAmount) * 100 : 0;
        const remaining = b.limitAmount - spent;
        return { ...b, spent, pct, remaining };
      })
      .sort((a, b) => b.pct - a.pct);
  }, [budgets, transactions, selectedMonth]);

  const totals = useMemo(() => {
    const limit = monthBudgets.reduce((s, b) => s + b.limitAmount, 0);
    const spent = monthBudgets.reduce((s, b) => s + b.spent, 0);
    return { limit, spent, remaining: limit - spent, pct: limit > 0 ? (spent / limit) * 100 : 0 };
  }, [monthBudgets]);

  const openCreate = () => {
    setEditing(null);
    const usedCats = new Set(monthBudgets.map((b) => b.category));
    const nextCat = EXPENSE_CATEGORIES.find((c) => !usedCats.has(c)) ?? EXPENSE_CATEGORIES[0];
    setCategory(nextCat);
    setLimitAmount('');
    setAlertThreshold('80');
    setError('');
    setModalOpen(true);
  };

  const openEdit = (b: BudgetRecord) => {
    setEditing(b);
    setCategory(b.category);
    setLimitAmount(String(b.limitAmount));
    setAlertThreshold(String(b.alertThreshold));
    setError('');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const numLimit = Number(limitAmount);
    const numThreshold = Number(alertThreshold);
    if (!Number.isFinite(numLimit) || numLimit <= 0) {
      setError('Enter a valid monthly budget limit greater than zero.');
      return;
    }
    if (!Number.isFinite(numThreshold) || numThreshold < 10 || numThreshold > 100) {
      setError('Alert threshold must be between 10% and 100%.');
      return;
    }
    setSaving(true);
    try {
      await onSaveBudget({
        id: editing?.id,
        category,
        month: selectedMonth,
        limitAmount: numLimit,
        alertThreshold: numThreshold,
      });
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save budget.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-white">Monthly budgets</h2>
          <p className="text-sm text-slate-400 mt-1">
            Category limits and spending warnings for {formatMonthLabel(selectedMonth)}.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#04120C] text-sm font-semibold transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Set Budget Limit
        </button>
      </div>

      {/* Overview Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-400">Total monthly limit</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-white">
            {formatMoney(totals.limit, currency)}
          </div>
        </div>
        <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-400">Spent against budgets</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-100">
            {formatMoney(totals.spent, currency)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {totals.pct.toFixed(1)}% utilized
          </div>
        </div>
        <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-400">Remaining allowance</div>
          <div
            className={`mt-2 text-2xl font-semibold font-mono tabular-nums ${
              totals.remaining < 0 ? 'text-rose-400' : 'text-emerald-400'
            }`}
          >
            {formatMoney(totals.remaining, currency)}
          </div>
        </div>
      </div>

      {monthBudgets.length === 0 ? (
        <div className="bg-[#0E1A2B] border border-slate-800 rounded-xl p-12 text-center">
          <p className="text-sm text-slate-400 mb-4">
            No budgets configured for {formatMonthLabel(selectedMonth)}.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#04120C] text-sm font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Create First Budget
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {monthBudgets.map((b) => {
            const isOver = b.pct >= 100;
            const isWarn = !isOver && b.pct >= b.alertThreshold;
            return (
              <div key={b.id} className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-white">{b.category}</h3>
                    <div
                      className={`mt-1 flex items-center gap-1.5 text-xs ${
                        isOver ? 'text-rose-400' : isWarn ? 'text-amber-300' : 'text-emerald-400'
                      }`}
                    >
                      {isOver || isWarn ? (
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>
                        {isOver
                          ? `Over budget by ${formatMoney(Math.abs(b.remaining), currency)}`
                          : isWarn
                            ? `Approaching limit (${b.alertThreshold}% alert threshold)`
                            : 'On track'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(b)}
                      className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                      aria-label={`Edit ${b.category} budget`}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteBudget(b.id)}
                      className="p-1.5 rounded-md text-slate-400 hover:text-rose-400 hover:bg-slate-800 cursor-pointer"
                      aria-label={`Delete ${b.category} budget`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="mt-5 flex items-baseline justify-between font-mono tabular-nums">
                  <span className="text-lg font-semibold text-white">{formatMoney(b.spent, currency)}</span>
                  <span className="text-xs text-slate-400">of {formatMoney(b.limitAmount, currency)} ({b.pct.toFixed(0)}%)</span>
                </div>

                <div className="mt-2.5 h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all ${isOver ? 'bg-rose-500' : isWarn ? 'bg-amber-400' : 'bg-emerald-500'}`}
                    style={{ width: `${Math.min(100, b.pct)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? 'Edit budget limit' : 'Set category budget'}
        description={`Applies to ${formatMonthLabel(selectedMonth)}.`}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {error && (
            <div role="alert" className="px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
              {error}
            </div>
          )}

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

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Limit ({currency})</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={limitAmount}
                onChange={(e) => setLimitAmount(e.target.value)}
                placeholder="500.00"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white font-mono tabular-nums text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Warning alert at (%)</label>
              <input
                type="number"
                min="10"
                max="100"
                required
                value={alertThreshold}
                onChange={(e) => setAlertThreshold(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white font-mono tabular-nums text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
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
              {saving ? 'Saving...' : 'Save budget'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
