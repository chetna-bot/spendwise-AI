import React, { useState } from 'react';
import {
  Landmark,
  Wallet,
  Smartphone,
  CreditCard,
  Plus,
  ArrowLeftRight,
  Pencil,
  Trash2,
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import { ACCOUNT_TYPES, accountTypeLabel, formatMoney } from '../../lib/finance-utils';
import type { AccountType, CurrencyCode, FinancialAccount } from '../../types/finance';

interface AccountsViewProps {
  currency: CurrencyCode;
  accounts: FinancialAccount[];
  onCreateAccount: (input: {
    name: string;
    type: AccountType;
    institution: string;
    balance: number;
    creditLimit: number;
    lastFour: string;
    currency: CurrencyCode;
  }) => Promise<void>;
  onUpdateAccount: (
    id: string,
    input: {
      name: string;
      type: AccountType;
      institution: string;
      balance: number;
      creditLimit: number;
      lastFour: string;
      currency: CurrencyCode;
    },
  ) => Promise<void>;
  onDeleteAccount: (id: string) => Promise<void>;
  onOpenTransfer: () => void;
}

const TYPE_ICONS: Record<AccountType, React.ComponentType<{ className?: string }>> = {
  bank: Landmark,
  cash: Wallet,
  upi: Smartphone,
  credit_card: CreditCard,
};

export function AccountsView({
  currency,
  accounts,
  onCreateAccount,
  onUpdateAccount,
  onDeleteAccount,
  onOpenTransfer,
}: AccountsViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<FinancialAccount | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('bank');
  const [institution, setInstitution] = useState('');
  const [balance, setBalance] = useState('0');
  const [creditLimit, setCreditLimit] = useState('0');
  const [lastFour, setLastFour] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const netWorth = accounts.reduce((s, a) => s + a.balance, 0);
  const totalAssets = accounts.filter((a) => a.balance > 0).reduce((s, a) => s + a.balance, 0);
  const totalDebt = accounts.filter((a) => a.balance < 0).reduce((s, a) => s + Math.abs(a.balance), 0);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setType('bank');
    setInstitution('');
    setBalance('0');
    setCreditLimit('0');
    setLastFour('');
    setError('');
    setModalOpen(true);
  };

  const openEdit = (acc: FinancialAccount) => {
    setEditing(acc);
    setName(acc.name);
    setType(acc.type);
    setInstitution(acc.institution);
    setBalance(String(acc.balance));
    setCreditLimit(String(acc.creditLimit));
    setLastFour(acc.lastFour);
    setError('');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const numBal = Number(balance);
    const numLimit = Number(creditLimit);
    if (!name.trim()) {
      setError('Account name is required.');
      return;
    }
    if (!Number.isFinite(numBal)) {
      setError('Enter a valid balance amount.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        type,
        institution: institution.trim(),
        balance: numBal,
        creditLimit: Number.isFinite(numLimit) && numLimit >= 0 ? numLimit : 0,
        lastFour: lastFour.trim().slice(0, 8),
        currency,
      };
      if (editing) {
        await onUpdateAccount(editing.id, payload);
      } else {
        await onCreateAccount(payload);
      }
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save account.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-white">Accounts & wallets</h2>
          <p className="text-sm text-slate-400 mt-1">Manage bank, cash, UPI, and credit card balances.</p>
        </div>
        <div className="flex items-center gap-2.5">
          {accounts.length >= 2 && (
            <button
              type="button"
              onClick={onOpenTransfer}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#132238] hover:bg-slate-800 border border-slate-700 text-slate-100 text-sm font-medium transition-colors cursor-pointer"
            >
              <ArrowLeftRight className="w-4 h-4 text-sky-400" />
              Transfer
            </button>
          )}
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#04120C] text-sm font-semibold transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Account
          </button>
        </div>
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-400">Net balance</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-white">
            {formatMoney(netWorth, currency)}
          </div>
        </div>
        <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-400">Total positive balances</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-emerald-400">
            {formatMoney(totalAssets, currency)}
          </div>
        </div>
        <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-400">Outstanding credit balance</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-rose-300">
            {formatMoney(totalDebt, currency)}
          </div>
        </div>
      </div>

      {accounts.length === 0 ? (
        <div className="bg-[#0E1A2B] border border-slate-800 rounded-xl p-12 text-center">
          <p className="text-sm text-slate-400 mb-4">No financial accounts added yet.</p>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#04120C] text-sm font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add First Account
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {accounts.map((acc) => {
            const Icon = TYPE_ICONS[acc.type];
            const isCard = acc.type === 'credit_card';
            const used = isCard ? Math.abs(Math.min(0, acc.balance)) : 0;
            const utilPct = isCard && acc.creditLimit > 0 ? Math.min(100, (used / acc.creditLimit) * 100) : 0;
            return (
              <div key={acc.id} className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-5 flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-lg bg-[#132238] border border-slate-700/70 flex items-center justify-center shrink-0">
                        <Icon className="w-5 h-5 text-emerald-400" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-white truncate">{acc.name}</h3>
                        <p className="text-xs text-slate-400 truncate mt-0.5">
                          {accountTypeLabel(acc.type)}
                          {acc.institution ? ` · ${acc.institution}` : ''}
                          {acc.lastFour ? ` · ••${acc.lastFour}` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEdit(acc)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                        aria-label={`Edit ${acc.name}`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteAccount(acc.id)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-400 hover:bg-slate-800 cursor-pointer"
                        aria-label={`Delete ${acc.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-6">
                    <div className="text-xs text-slate-500">Current balance</div>
                    <div
                      className={`mt-1 text-2xl font-semibold font-mono tabular-nums ${
                        acc.balance < 0 ? 'text-rose-300' : 'text-white'
                      }`}
                    >
                      {formatMoney(acc.balance, currency)}
                    </div>
                  </div>
                </div>

                {isCard && acc.creditLimit > 0 && (
                  <div className="mt-5 pt-4 border-t border-slate-800/70">
                    <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
                      <span>Credit utilization</span>
                      <span className="font-mono tabular-nums">
                        {utilPct.toFixed(0)}% of {formatMoney(acc.creditLimit, currency, true)}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full ${utilPct >= 75 ? 'bg-rose-500' : utilPct >= 30 ? 'bg-amber-400' : 'bg-emerald-500'}`}
                        style={{ width: `${utilPct}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? 'Edit account' : 'Add account'}
        description="Use a negative balance for money currently owed on a credit card."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {error && (
            <div role="alert" className="px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Account name</label>
            <input
              type="text"
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Primary Checking, GPay UPI"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Account type</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as AccountType)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white text-sm focus:border-emerald-500 focus:outline-none"
              >
                {ACCOUNT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Institution (optional)</label>
              <input
                type="text"
                maxLength={80}
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                placeholder="e.g. Chase, HDFC"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Balance ({currency})</label>
              <input
                type="number"
                step="0.01"
                required
                value={balance}
                onChange={(e) => setBalance(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white font-mono tabular-nums text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Last 4 digits (optional)</label>
              <input
                type="text"
                maxLength={8}
                value={lastFour}
                onChange={(e) => setLastFour(e.target.value)}
                placeholder="4821"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white font-mono text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          {type === 'credit_card' && (
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Credit limit ({currency})</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={creditLimit}
                onChange={(e) => setCreditLimit(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white font-mono tabular-nums text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
          )}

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
              {saving ? 'Saving...' : editing ? 'Save changes' : 'Add account'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
