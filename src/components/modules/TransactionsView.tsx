import React, { useMemo, useState } from 'react';
import { Plus, Search, Pencil, Trash2 } from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
  formatMoney,
  formatShortDate,
  paymentMethodLabel,
} from '../../lib/finance-utils';
import type {
  CurrencyCode,
  FinancialAccount,
  TransactionRecord,
} from '../../types/finance';

interface TransactionsViewProps {
  currency: CurrencyCode;
  transactions: TransactionRecord[];
  accounts: FinancialAccount[];
  onAdd: () => void;
  onEdit: (tx: TransactionRecord) => void;
  onDelete: (tx: TransactionRecord) => Promise<void>;
}

export function TransactionsView({
  currency,
  transactions,
  accounts,
  onAdd,
  onEdit,
  onDelete,
}: TransactionsViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense' | 'transfer'>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [methodFilter, setMethodFilter] = useState('all');
  const [accountFilter, setAccountFilter] = useState('all');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a.name])), [accounts]);
  const allCategories = useMemo(
    () => Array.from(new Set([...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES, 'Account Transfer'])),
    [],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions
      .filter((t) => (typeFilter === 'all' ? true : t.type === typeFilter))
      .filter((t) => (categoryFilter === 'all' ? true : t.category === categoryFilter))
      .filter((t) => (methodFilter === 'all' ? true : t.paymentMethod === methodFilter))
      .filter((t) => (accountFilter === 'all' ? true : t.accountId === accountFilter || t.toAccountId === accountFilter))
      .filter((t) => {
        if (!q) return true;
        return (
          t.description.toLowerCase().includes(q) ||
          t.merchant.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          t.notes.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [transactions, search, typeFilter, categoryFilter, methodFilter, accountFilter]);

  const totals = useMemo(() => {
    const income = filtered.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
    const expense = filtered.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
    return { income, expense, net: income - expense };
  }, [filtered]);

  const handleDelete = async (tx: TransactionRecord) => {
    setDeletingId(tx.id);
    try {
      await onDelete(tx);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-white">Transaction history</h2>
          <p className="text-sm text-slate-400 mt-1">
            {filtered.length} matching records · Inflows{' '}
            <span className="font-mono tabular-nums text-emerald-400">{formatMoney(totals.income, currency)}</span>
            {' '}· Outflows{' '}
            <span className="font-mono tabular-nums text-rose-300">{formatMoney(totals.expense, currency)}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={onAdd}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#04120C] text-sm font-semibold transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add Transaction
        </button>
      </div>

      {/* Filters bar */}
      <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search description, merchant, category, or notes..."
              className="w-full pl-9 pr-4 py-2 rounded-lg bg-[#08101C] border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#08101C] border border-slate-800 rounded-lg shrink-0">
            {(['all', 'income', 'expense', 'transfer'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer whitespace-nowrap ${
                  typeFilter === t ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-400 hover:text-white'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 rounded-lg bg-[#08101C] border border-slate-800 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
          >
            <option value="all">All categories</option>
            {allCategories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value)}
            className="px-3 py-2 rounded-lg bg-[#08101C] border border-slate-800 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
          >
            <option value="all">All payment methods</option>
            {PAYMENT_METHODS.map((pm) => (
              <option key={pm.value} value={pm.value}>
                {pm.label}
              </option>
            ))}
          </select>

          <select
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            className="px-3 py-2 rounded-lg bg-[#08101C] border border-slate-800 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
          >
            <option value="all">All accounts</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-16 text-center px-6">
            <p className="text-sm text-slate-400">No transactions match your current filters.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left min-w-[740px]">
              <thead className="bg-[#0B1524] border-b border-slate-800/90 text-xs text-slate-400">
                <tr>
                  <th className="py-3 px-4 font-medium">Date</th>
                  <th className="py-3 px-4 font-medium">Description</th>
                  <th className="py-3 px-4 font-medium">Category</th>
                  <th className="py-3 px-4 font-medium">Account</th>
                  <th className="py-3 px-4 font-medium">Method</th>
                  <th className="py-3 px-4 font-medium text-right">Amount</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filtered.map((tx) => {
                  const sourceName = accountMap.get(tx.accountId) ?? 'Account';
                  const destName = tx.toAccountId ? accountMap.get(tx.toAccountId) ?? 'Account' : '';
                  return (
                    <tr key={tx.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-400 whitespace-nowrap">
                        {formatShortDate(tx.date)}
                      </td>
                      <td className="py-3 px-4 max-w-[260px]">
                        <div className="text-slate-100 font-medium truncate">{tx.description}</div>
                        {(tx.merchant || tx.source !== 'manual') && (
                          <div className="text-xs text-slate-500 truncate mt-0.5">
                            {tx.merchant}
                            {tx.merchant && tx.source !== 'manual' ? ' · ' : ''}
                            {tx.source === 'receipt_ocr'
                              ? 'Scanned receipt'
                              : tx.source === 'recurring_bill'
                                ? 'Recurring bill'
                                : tx.source === 'goal_contribution'
                                  ? 'Savings contribution'
                                  : tx.source === 'transfer'
                                    ? 'Transfer'
                                    : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-300 whitespace-nowrap">{tx.category}</td>
                      <td className="py-3 px-4 text-xs text-slate-300 whitespace-nowrap">
                        {tx.type === 'transfer' && destName ? `${sourceName} → ${destName}` : sourceName}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-400 whitespace-nowrap">
                        {paymentMethodLabel(tx.paymentMethod)}
                      </td>
                      <td
                        className={`py-3 px-4 font-mono tabular-nums text-right font-medium whitespace-nowrap ${
                          tx.type === 'income'
                            ? 'text-emerald-400'
                            : tx.type === 'transfer'
                              ? 'text-sky-300'
                              : 'text-slate-100'
                        }`}
                      >
                        {tx.type === 'income' ? '+' : tx.type === 'expense' ? '-' : ''}
                        {formatMoney(tx.amount, currency)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onEdit(tx)}
                            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                            aria-label={`Edit ${tx.description}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={deletingId === tx.id}
                            onClick={() => handleDelete(tx)}
                            className="p-1.5 rounded-md text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-40"
                            aria-label={`Delete ${tx.description}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
