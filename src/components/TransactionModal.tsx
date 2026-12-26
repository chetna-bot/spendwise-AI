import React, { useEffect, useState } from 'react';
import { Modal } from './ui/Modal';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
  getTodayIso,
} from '../lib/finance-utils';
import type {
  CurrencyCode,
  FinancialAccount,
  PaymentMethod,
  TransactionRecord,
  TransactionType,
} from '../types/finance';

interface TransactionModalProps {
  open: boolean;
  onClose: () => void;
  accounts: FinancialAccount[];
  existingTransactions: TransactionRecord[];
  currency: CurrencyCode;
  editing?: TransactionRecord | null;
  defaultType?: TransactionType;
  onSubmit: (data: {
    type: TransactionType;
    amount: number;
    category: string;
    description: string;
    merchant: string;
    date: string;
    accountId: string;
    toAccountId?: string;
    paymentMethod: PaymentMethod;
    notes: string;
  }) => Promise<void>;
}

export function TransactionModal({
  open,
  onClose,
  accounts,
  existingTransactions,
  currency,
  editing,
  defaultType = 'expense',
  onSubmit,
}: TransactionModalProps) {
  const [type, setType] = useState<TransactionType>(defaultType);
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [merchant, setMerchant] = useState('');
  const [date, setDate] = useState(getTodayIso());
  const [accountId, setAccountId] = useState('');
  const [toAccountId, setToAccountId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('bank_transfer');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [duplicateConfirmed, setDuplicateConfirmed] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    setDuplicateConfirmed(false);
    if (editing) {
      setType(editing.type);
      setAmount(String(editing.amount));
      setCategory(editing.category);
      setDescription(editing.description);
      setMerchant(editing.merchant);
      setDate(editing.date);
      setAccountId(editing.accountId);
      setToAccountId(editing.toAccountId || '');
      setPaymentMethod(editing.paymentMethod);
      setNotes(editing.notes);
    } else {
      setType(defaultType);
      setAmount('');
      setCategory(defaultType === 'income' ? INCOME_CATEGORIES[0] : defaultType === 'transfer' ? 'Account Transfer' : EXPENSE_CATEGORIES[1]);
      setDescription('');
      setMerchant('');
      setDate(getTodayIso());
      setAccountId(accounts[0]?.id ?? '');
      setToAccountId(accounts[1]?.id ?? '');
      setPaymentMethod('bank_transfer');
      setNotes('');
    }
  }, [open, editing, defaultType, accounts]);

  const handleTypeChange = (next: TransactionType) => {
    setType(next);
    setDuplicateConfirmed(false);
    if (next === 'income') setCategory(INCOME_CATEGORIES[0]);
    else if (next === 'expense') setCategory(EXPENSE_CATEGORIES[1]);
    else setCategory('Account Transfer');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Enter a valid amount greater than zero.');
      return;
    }
    if (!description.trim()) {
      setError('Enter a short description for this transaction.');
      return;
    }
    if (!accountId) {
      setError('Please create an account first before logging a transaction.');
      return;
    }
    if (type === 'transfer' && (!toAccountId || toAccountId === accountId)) {
      setError('Choose a different destination account for the transfer.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError('Select a valid transaction date.');
      return;
    }

    // Duplicate transaction check on new entries
    if (!editing && !duplicateConfirmed) {
      const cleanDesc = description.trim().toLowerCase();
      const dup = existingTransactions.some(
        (tx) =>
          tx.type === type &&
          tx.date === date &&
          tx.accountId === accountId &&
          Math.abs(tx.amount - parsedAmount) < 0.005 &&
          tx.description.trim().toLowerCase() === cleanDesc,
      );
      if (dup) {
        setDuplicateConfirmed(true);
        setError('A matching transaction with the same date, account, description, and amount already exists. Click "Save transaction" again to confirm.');
        return;
      }
    }

    setSaving(true);
    try {
      await onSubmit({
        type,
        amount: parsedAmount,
        category: type === 'transfer' ? 'Account Transfer' : category,
        description: description.trim(),
        merchant: merchant.trim(),
        date,
        accountId,
        toAccountId: type === 'transfer' ? toAccountId : '',
        paymentMethod,
        notes: notes.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save transaction.');
    } finally {
      setSaving(false);
    }
  };

  const categoryOptions = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  return (
    <Modal
      open={open}
      title={editing ? 'Edit transaction' : 'Record transaction'}
      description="Account balances update automatically when you save."
      onClose={onClose}
    >
      {accounts.length === 0 ? (
        <div className="py-4 text-center">
          <p className="text-sm text-slate-300 mb-4">
            Add a bank, cash, UPI, or credit card account first so SpendWise can track your balance accurately.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm font-medium text-white cursor-pointer"
          >
            Close
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Type segmented tabs */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-[#08101C] border border-slate-800 rounded-lg">
            {(['expense', 'income', 'transfer'] as TransactionType[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => handleTypeChange(t)}
                className={`py-2 text-xs font-semibold rounded-md capitalize transition-colors cursor-pointer ${
                  type === t
                    ? t === 'income'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : t === 'expense'
                        ? 'bg-rose-500/20 text-rose-300'
                        : 'bg-sky-500/20 text-sky-300'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {error && (
            <div role="alert" className="px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">
                Amount ({currency})
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white font-mono tabular-nums text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Date</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Description</label>
            <input
              type="text"
              required
              maxLength={200}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={type === 'income' ? 'e.g. Monthly salary deposit' : type === 'transfer' ? 'e.g. Move funds to checking' : 'e.g. Weekly grocery run'}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            {type !== 'transfer' && (
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white text-sm focus:border-emerald-500 focus:outline-none"
                >
                  {categoryOptions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">
                {type === 'transfer' ? 'From Account' : 'Account'}
              </label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white text-sm focus:border-emerald-500 focus:outline-none"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))}
              </select>
            </div>

            {type === 'transfer' && (
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">To Account</label>
                <select
                  value={toAccountId}
                  onChange={(e) => setToAccountId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white text-sm focus:border-emerald-500 focus:outline-none"
                >
                  {accounts
                    .filter((a) => a.id !== accountId)
                    .map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))}
                </select>
              </div>
            )}
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Payment Method</label>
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

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Merchant (optional)</label>
              <input
                type="text"
                maxLength={120}
                value={merchant}
                onChange={(e) => setMerchant(e.target.value)}
                placeholder="Store or counterparty"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Notes (optional)</label>
            <textarea
              rows={2}
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add reference details..."
              className="w-full px-3.5 py-2 rounded-lg bg-[#08101C] border border-slate-800 text-white text-sm focus:border-emerald-500 focus:outline-none resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-lg text-sm font-medium text-slate-300 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-[#04120C] text-sm font-semibold transition-colors cursor-pointer"
            >
              {saving ? 'Saving...' : editing ? 'Save changes' : 'Save transaction'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
