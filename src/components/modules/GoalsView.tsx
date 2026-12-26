import React, { useState } from 'react';
import { Plus, Target, Pencil, Trash2, PiggyBank } from 'lucide-react';
import { Modal } from '../ui/Modal';
import {
  GOAL_CATEGORIES,
  PAYMENT_METHODS,
  daysUntilDate,
  formatMoney,
  formatShortDate,
  getTodayIso,
} from '../../lib/finance-utils';
import type {
  CurrencyCode,
  FinancialAccount,
  PaymentMethod,
  SavingsGoalRecord,
} from '../../types/finance';

interface GoalsViewProps {
  currency: CurrencyCode;
  goals: SavingsGoalRecord[];
  accounts: FinancialAccount[];
  onSaveGoal: (input: {
    id?: string;
    name: string;
    targetAmount: number;
    currentAmount?: number;
    deadline: string;
    category: string;
    notes: string;
  }) => Promise<void>;
  onContribute: (
    goal: SavingsGoalRecord,
    amount: number,
    sourceAccountId?: string,
    paymentMethod?: PaymentMethod,
  ) => Promise<void>;
  onDeleteGoal: (id: string) => Promise<void>;
}

export function GoalsView({
  currency,
  goals,
  accounts,
  onSaveGoal,
  onContribute,
  onDeleteGoal,
}: GoalsViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SavingsGoalRecord | null>(null);
  const [name, setName] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [currentAmount, setCurrentAmount] = useState('0');
  const [deadline, setDeadline] = useState(getTodayIso());
  const [category, setCategory] = useState(GOAL_CATEGORIES[0]);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [contribGoal, setContribGoal] = useState<SavingsGoalRecord | null>(null);
  const [contribAmount, setContribAmount] = useState('');
  const [contribAccountId, setContribAccountId] = useState('');
  const [contribMethod, setContribMethod] = useState<PaymentMethod>('bank_transfer');
  const [contribSaving, setContribSaving] = useState(false);
  const [contribError, setContribError] = useState('');

  const totalSaved = goals.reduce((s, g) => s + g.currentAmount, 0);
  const totalTarget = goals.reduce((s, g) => s + g.targetAmount, 0);
  const overallPct = totalTarget > 0 ? (totalSaved / totalTarget) * 100 : 0;

  const openCreate = () => {
    setEditing(null);
    setName('');
    setTargetAmount('');
    setCurrentAmount('0');
    const nextYear = new Date();
    nextYear.setMonth(nextYear.getMonth() + 6);
    setDeadline(nextYear.toISOString().slice(0, 10));
    setCategory(GOAL_CATEGORIES[0]);
    setNotes('');
    setError('');
    setModalOpen(true);
  };

  const openEdit = (g: SavingsGoalRecord) => {
    setEditing(g);
    setName(g.name);
    setTargetAmount(String(g.targetAmount));
    setCurrentAmount(String(g.currentAmount));
    setDeadline(g.deadline);
    setCategory(g.category);
    setNotes(g.notes);
    setError('');
    setModalOpen(true);
  };

  const openContrib = (g: SavingsGoalRecord) => {
    setContribGoal(g);
    setContribAmount('');
    setContribAccountId(accounts[0]?.id ?? '');
    setContribMethod('bank_transfer');
    setContribError('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const target = Number(targetAmount);
    const current = Number(currentAmount);
    if (!name.trim()) {
      setError('Enter a goal name.');
      return;
    }
    if (!Number.isFinite(target) || target <= 0) {
      setError('Enter a target amount greater than zero.');
      return;
    }
    setSaving(true);
    try {
      await onSaveGoal({
        id: editing?.id,
        name: name.trim(),
        targetAmount: target,
        currentAmount: Number.isFinite(current) && current >= 0 ? current : 0,
        deadline,
        category,
        notes: notes.trim(),
      });
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save goal.');
    } finally {
      setSaving(false);
    }
  };

  const handleContribute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contribGoal) return;
    setContribError('');
    const amt = Number(contribAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setContribError('Enter a contribution amount greater than zero.');
      return;
    }
    setContribSaving(true);
    try {
      await onContribute(contribGoal, amt, contribAccountId || undefined, contribMethod);
      setContribGoal(null);
    } catch (err) {
      setContribError(err instanceof Error ? err.message : 'Unable to log contribution.');
    } finally {
      setContribSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-white">Savings goals</h2>
          <p className="text-sm text-slate-400 mt-1">
            Set financial targets, log contributions, and track target deadlines.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#04120C] text-sm font-semibold cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          New Goal
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-400">Total saved</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-emerald-400">
            {formatMoney(totalSaved, currency)}
          </div>
        </div>
        <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-400">Combined target</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-white">
            {formatMoney(totalTarget, currency)}
          </div>
        </div>
        <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-400">Overall completion</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-white">
            {overallPct.toFixed(1)}%
          </div>
        </div>
      </div>

      {goals.length === 0 ? (
        <div className="bg-[#0E1A2B] border border-slate-800 rounded-xl p-12 text-center">
          <Target className="w-8 h-8 text-slate-500 mx-auto mb-3" />
          <p className="text-sm text-slate-400 mb-4">No savings goals created yet.</p>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#04120C] text-sm font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Create First Goal
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {goals.map((g) => {
            const pct = g.targetAmount > 0 ? Math.min(100, (g.currentAmount / g.targetAmount) * 100) : 0;
            const remaining = Math.max(0, g.targetAmount - g.currentAmount);
            const daysLeft = daysUntilDate(g.deadline);
            const done = g.currentAmount >= g.targetAmount;
            return (
              <div key={g.id} className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-5 flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold text-white truncate">{g.name}</h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {g.category} · Deadline {formatShortDate(g.deadline)}
                        {!done && daysLeft >= 0 ? ` · ${daysLeft}d left` : !done ? ' · Past deadline' : ' · Completed'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEdit(g)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                        aria-label={`Edit ${g.name}`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteGoal(g.id)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-400 hover:bg-slate-800 cursor-pointer"
                        aria-label={`Delete ${g.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-5 flex items-baseline justify-between font-mono tabular-nums">
                    <span className="text-xl font-semibold text-white">{formatMoney(g.currentAmount, currency)}</span>
                    <span className="text-xs text-slate-400">
                      of {formatMoney(g.targetAmount, currency)} ({pct.toFixed(0)}%)
                    </span>
                  </div>

                  <div className="mt-2.5 h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full transition-all ${done ? 'bg-emerald-400' : 'bg-emerald-500'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  {g.notes && <p className="text-xs text-slate-500 mt-3 leading-relaxed">{g.notes}</p>}
                </div>

                <div className="mt-5 pt-4 border-t border-slate-800/70 flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-400 font-mono tabular-nums">
                    {done ? 'Target reached' : `${formatMoney(remaining, currency)} remaining`}
                  </span>
                  <button
                    type="button"
                    onClick={() => openContrib(g)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <PiggyBank className="w-3.5 h-3.5" />
                    Add Contribution
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Goal create/edit modal */}
      <Modal
        open={modalOpen}
        title={editing ? 'Edit savings goal' : 'Create savings goal'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {error && (
            <div role="alert" className="px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Goal name</label>
            <input
              type="text"
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Emergency Fund, Home Down Payment"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Target amount ({currency})</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={targetAmount}
                onChange={(e) => setTargetAmount(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white font-mono tabular-nums text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
            {!editing && (
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">Starting balance</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={currentAmount}
                  onChange={(e) => setCurrentAmount(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white font-mono tabular-nums text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>
            )}
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white text-sm focus:border-emerald-500 focus:outline-none"
              >
                {GOAL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Target deadline</label>
              <input
                type="date"
                required
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Notes (optional)</label>
            <textarea
              rows={2}
              maxLength={300}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg bg-[#08101C] border border-slate-800 text-white text-sm focus:border-emerald-500 focus:outline-none resize-none"
            />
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
              {saving ? 'Saving...' : 'Save goal'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Contribution Modal */}
      <Modal
        open={Boolean(contribGoal)}
        title={contribGoal ? `Contribute to ${contribGoal.name}` : 'Contribute'}
        description="Optionally deduct this contribution from one of your active accounts."
        onClose={() => setContribGoal(null)}
      >
        <form onSubmit={handleContribute} className="space-y-4">
          {contribError && (
            <div role="alert" className="px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
              {contribError}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Amount ({currency})</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={contribAmount}
              onChange={(e) => setContribAmount(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white font-mono tabular-nums text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Source account (optional)</label>
              <select
                value={contribAccountId}
                onChange={(e) => setContribAccountId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white text-sm focus:border-emerald-500 focus:outline-none"
              >
                <option value="">Track balance only</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Method</label>
              <select
                value={contribMethod}
                onChange={(e) => setContribMethod(e.target.value as PaymentMethod)}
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

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setContribGoal(null)}
              className="px-4 py-2.5 rounded-lg text-sm font-medium text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={contribSaving}
              className="px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-[#04120C] text-sm font-semibold cursor-pointer"
            >
              {contribSaving ? 'Logging...' : 'Log contribution'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
