import React, { useEffect, useState } from 'react';
import { Save, Trash2, Database, LogOut, CheckCircle2 } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { CURRENCIES } from '../../lib/finance-utils';
import type { CurrencyCode, NotificationPrefs, UserProfile } from '../../types/finance';

interface SettingsViewProps {
  profile: UserProfile;
  onSaveProfile: (updates: {
    displayName: string;
    currency: CurrencyCode;
    monthlyIncomeTarget: number;
    notifications: NotificationPrefs;
  }) => Promise<void>;
  onSeedSample: () => Promise<void>;
  onClearAllData: () => Promise<void>;
  onSignOut: () => void;
  hasAnyData: boolean;
}

export function SettingsView({
  profile,
  onSaveProfile,
  onSeedSample,
  onClearAllData,
  onSignOut,
  hasAnyData,
}: SettingsViewProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [currency, setCurrency] = useState<CurrencyCode>(profile.currency);
  const [monthlyIncomeTarget, setMonthlyIncomeTarget] = useState(String(profile.monthlyIncomeTarget ?? 0));
  const [prefs, setPrefs] = useState<NotificationPrefs>({ ...profile.notifications });
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [error, setError] = useState('');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    setDisplayName(profile.displayName);
    setCurrency(profile.currency);
    setMonthlyIncomeTarget(String(profile.monthlyIncomeTarget ?? 0));
    setPrefs({ ...profile.notifications });
  }, [profile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSavedMsg('');
    if (!displayName.trim()) {
      setError('Display name cannot be empty.');
      return;
    }
    setSaving(true);
    try {
      await onSaveProfile({
        displayName: displayName.trim(),
        currency,
        monthlyIncomeTarget: Math.max(0, Number(monthlyIncomeTarget) || 0),
        notifications: prefs,
      });
      setSavedMsg('Settings saved to your account.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    setResetting(true);
    try {
      await onClearAllData();
      setConfirmResetOpen(false);
      setSavedMsg('All financial records cleared from your workspace.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to clear financial records.');
    } finally {
      setResetting(false);
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    setError('');
    try {
      await onSeedSample();
      setSavedMsg('Starter sample workspace added.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load sample data.');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-white">Settings & preferences</h2>
        <p className="text-sm text-slate-400 mt-1">
          Configure your profile, display currency, notification preferences, and account data.
        </p>
      </div>

      {error && (
        <div role="alert" className="px-4 py-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
          {error}
        </div>
      )}

      {savedMsg && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedMsg}</span>
        </div>
      )}

      <form onSubmit={handleSave} className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-6 space-y-6">
        <div>
          <h3 className="text-base font-semibold text-white mb-4">User profile & currency</h3>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Display name</label>
              <input
                type="text"
                required
                maxLength={100}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Account email</label>
              <input
                type="email"
                value={profile.email}
                disabled
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C]/60 border border-slate-800 text-slate-500 text-sm cursor-not-allowed"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4 mt-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Primary currency</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white text-sm focus:border-emerald-500 focus:outline-none"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">
                Monthly income target ({currency})
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={monthlyIncomeTarget}
                onChange={(e) => setMonthlyIncomeTarget(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white font-mono tabular-nums text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="pt-6 border-t border-slate-800/80">
          <h3 className="text-base font-semibold text-white mb-4">Notification preferences</h3>
          <div className="space-y-3">
            {([
              { key: 'billReminders', label: 'Upcoming recurring bill reminders' },
              { key: 'budgetAlerts', label: 'Budget warning & overrun alerts' },
              { key: 'overdueAlerts', label: 'Overdue payment notifications' },
              { key: 'monthlySummary', label: 'Monthly financial summary alerts' },
            ] as const).map((item) => (
              <label key={item.key} className="flex items-center justify-between gap-4 cursor-pointer">
                <span className="text-sm text-slate-300">{item.label}</span>
                <input
                  type="checkbox"
                  checked={prefs[item.key]}
                  onChange={(e) => setPrefs({ ...prefs, [item.key]: e.target.checked })}
                  className="w-4 h-4 accent-emerald-500"
                />
              </label>
            ))}

            <div className="pt-2 max-w-[240px]">
              <label className="block text-xs font-medium text-slate-400 mb-1.5">
                Default bill reminder lead time (days)
              </label>
              <input
                type="number"
                min="0"
                max="30"
                value={prefs.reminderDaysBefore}
                onChange={(e) => setPrefs({ ...prefs, reminderDaysBefore: Number(e.target.value) || 0 })}
                className="w-full px-3.5 py-2 rounded-lg bg-[#08101C] border border-slate-800 text-white font-mono tabular-nums text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-[#04120C] text-sm font-semibold cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Preferences'}
          </button>
        </div>
      </form>

      {/* Account Management */}
      <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-6 space-y-4">
        <h3 className="text-base font-semibold text-white">Account & workspace data</h3>
        <div className="flex flex-wrap items-center gap-3">
          {!hasAnyData && (
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeed}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#132238] hover:bg-slate-800 border border-slate-700 text-sm font-medium text-slate-200 cursor-pointer disabled:opacity-50"
            >
              <Database className="w-4 h-4 text-emerald-400" />
              {seeding ? 'Loading...' : 'Load Sample Workspace'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setConfirmResetOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-sm font-medium text-rose-300 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            Clear All Financial Data
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#132238] hover:bg-slate-800 border border-slate-700 text-sm font-medium text-slate-200 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </div>

      <Modal
        open={confirmResetOpen}
        title="Clear all financial data?"
        description="This permanently deletes your accounts, transactions, budgets, recurring bills, savings goals, receipts, notifications, and chat history. Your sign-in profile remains active."
        onClose={() => setConfirmResetOpen(false)}
      >
        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => setConfirmResetOpen(false)}
            className="px-4 py-2.5 rounded-lg text-sm font-medium text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={resetting}
            onClick={handleClear}
            className="px-5 py-2.5 rounded-lg bg-rose-500 hover:bg-rose-400 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
          >
            {resetting ? 'Clearing...' : 'Delete Everything'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
