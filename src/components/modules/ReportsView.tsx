import React, { useMemo, useState } from 'react';
import { FileDown, FileSpreadsheet, FileText } from 'lucide-react';
import {
  exportReportCsv,
  exportReportExcel,
  exportReportPdf,
} from '../../lib/export-utils';
import {
  formatMoney,
  formatMonthLabel,
  getMonthListEndingAt,
} from '../../lib/finance-utils';
import type {
  BudgetRecord,
  CurrencyCode,
  FinancialAccount,
  RecurringBillRecord,
  SavingsGoalRecord,
  TransactionRecord,
} from '../../types/finance';

interface ReportsViewProps {
  userName: string;
  currency: CurrencyCode;
  selectedMonth: string;
  accounts: FinancialAccount[];
  transactions: TransactionRecord[];
  budgets: BudgetRecord[];
  bills: RecurringBillRecord[];
  goals: SavingsGoalRecord[];
}

export function ReportsView({
  userName,
  currency,
  selectedMonth,
  accounts,
  transactions,
  budgets,
  bills,
  goals,
}: ReportsViewProps) {
  const [scope, setScope] = useState<'month' | 'quarter' | 'all'>('month');
  const [statusMsg, setStatusMsg] = useState('');

  const scopedData = useMemo(() => {
    const months3 = new Set(getMonthListEndingAt(selectedMonth, 3));
    const filteredTxns = transactions
      .filter((t) => {
        if (scope === 'month') return t.date.startsWith(selectedMonth);
        if (scope === 'quarter') return months3.has(t.date.slice(0, 7));
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));

    const income = filteredTxns.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
    const expenses = filteredTxns.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
    const totalBalance = accounts.reduce((s, a) => s + a.balance, 0);
    const periodLabel =
      scope === 'month'
        ? formatMonthLabel(selectedMonth)
        : scope === 'quarter'
          ? `3 Months Ending ${formatMonthLabel(selectedMonth)}`
          : 'All Time';

    return {
      periodLabel,
      transactions: filteredTxns,
      summary: {
        income,
        expenses,
        savings: income - expenses,
        totalBalance,
      },
    };
  }, [scope, selectedMonth, transactions, accounts]);

  const buildPayload = () => ({
    userName,
    currency,
    periodLabel: scopedData.periodLabel,
    transactions: scopedData.transactions,
    accounts,
    budgets: scope === 'month' ? budgets.filter((b) => b.month === selectedMonth) : budgets,
    bills,
    goals,
    summary: scopedData.summary,
  });

  const [errorMsg, setErrorMsg] = useState('');

  const handleExport = async (kind: 'pdf' | 'excel' | 'csv') => {
    setErrorMsg('');
    setStatusMsg('');
    try {
      const payload = buildPayload();
      if (kind === 'pdf') exportReportPdf(payload);
      if (kind === 'excel') await exportReportExcel(payload);
      if (kind === 'csv') exportReportCsv(payload);
      setStatusMsg(`Downloaded ${kind.toUpperCase()} report for ${scopedData.periodLabel}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `Unable to export ${kind.toUpperCase()} report.`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-white">Financial reports & exports</h2>
          <p className="text-sm text-slate-400 mt-1">
            Export real statements in PDF, Excel (.xlsx), or CSV formats.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#0E1A2B] border border-slate-800 rounded-lg">
          {([
            { id: 'month', label: formatMonthLabel(selectedMonth) },
            { id: 'quarter', label: 'Last 3 Months' },
            { id: 'all', label: 'All Time' },
          ] as const).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setScope(opt.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                scope === opt.id ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-400 hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="px-4 py-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
          {errorMsg}
        </div>
      )}

      {statusMsg && (
        <div className="px-4 py-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300">
          {statusMsg}
        </div>
      )}

      {/* Summary preview */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-5">
          <div className="text-xs text-slate-400">Transactions included</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-white">
            {scopedData.transactions.length}
          </div>
        </div>
        <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-5">
          <div className="text-xs text-slate-400">Total income</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-emerald-400">
            {formatMoney(scopedData.summary.income, currency)}
          </div>
        </div>
        <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-5">
          <div className="text-xs text-slate-400">Total expenses</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-rose-300">
            {formatMoney(scopedData.summary.expenses, currency)}
          </div>
        </div>
        <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-5">
          <div className="text-xs text-slate-400">Net savings</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-white">
            {formatMoney(scopedData.summary.savings, currency)}
          </div>
        </div>
      </div>

      {/* Download cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <FileText className="w-6 h-6 text-rose-400 mb-3" />
            <h3 className="text-base font-semibold text-white">PDF Statement</h3>
            <p className="text-xs text-slate-400 mt-2 leading-relaxed">
              Formatted executive summary with KPI overview, full transaction ledger, and account balances table.
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleExport('pdf')}
            className="mt-6 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#04120C] text-sm font-semibold cursor-pointer"
          >
            <FileDown className="w-4 h-4" />
            Export PDF
          </button>
        </div>

        <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <FileSpreadsheet className="w-6 h-6 text-emerald-400 mb-3" />
            <h3 className="text-base font-semibold text-white">Excel Workbook (.xlsx)</h3>
            <p className="text-xs text-slate-400 mt-2 leading-relaxed">
              Multi-sheet workbook containing Summary, Transactions, Accounts, Budgets, Recurring Bills, and Savings Goals.
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleExport('excel')}
            className="mt-6 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#132238] hover:bg-slate-800 border border-slate-700 text-white text-sm font-semibold cursor-pointer"
          >
            <FileDown className="w-4 h-4" />
            Export Excel
          </button>
        </div>

        <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <FileDown className="w-6 h-6 text-sky-400 mb-3" />
            <h3 className="text-base font-semibold text-white">CSV Ledger</h3>
            <p className="text-xs text-slate-400 mt-2 leading-relaxed">
              Clean spreadsheet-ready CSV export compatible with accounting tools and custom analysis pipelines.
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleExport('csv')}
            className="mt-6 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#132238] hover:bg-slate-800 border border-slate-700 text-white text-sm font-semibold cursor-pointer"
          >
            <FileDown className="w-4 h-4" />
            Export CSV
          </button>
        </div>
      </div>
    </div>
  );
}
