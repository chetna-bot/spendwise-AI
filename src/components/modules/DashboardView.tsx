import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  ArrowRight,
  Plus,
  CalendarClock,
  Sparkles,
  ScanLine,
  Database,
  TrendingUp,
  TrendingDown,
} from 'lucide-react';
import {
  CATEGORY_COLORS,
  daysUntilDate,
  formatMoney,
  formatMonthLabel,
  formatShortDate,
  getMonthListEndingAt,
} from '../../lib/finance-utils';
import type {
  BudgetRecord,
  CurrencyCode,
  FinancialAccount,
  ModuleKey,
  RecurringBillRecord,
  SavingsGoalRecord,
  TransactionRecord,
} from '../../types/finance';

interface DashboardViewProps {
  currency: CurrencyCode;
  selectedMonth: string;
  accounts: FinancialAccount[];
  transactions: TransactionRecord[];
  budgets: BudgetRecord[];
  bills: RecurringBillRecord[];
  goals: SavingsGoalRecord[];
  onNavigate: (mod: ModuleKey) => void;
  onQuickAdd: () => void;
  onSeedSample: () => Promise<void>;
  seeding: boolean;
}

export function DashboardView({
  currency,
  selectedMonth,
  accounts,
  transactions,
  budgets,
  bills,
  goals,
  onNavigate,
  onQuickAdd,
  onSeedSample,
  seeding,
}: DashboardViewProps) {
  const isCompletelyEmpty = accounts.length === 0 && transactions.length === 0;

  const stats = useMemo(() => {
    const monthTxns = transactions.filter((t) => t.date.startsWith(selectedMonth));
    const income = monthTxns.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
    const expenses = monthTxns.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
    const savings = income - expenses;
    const totalBalance = accounts.reduce((s, a) => s + a.balance, 0);

    const monthBudgets = budgets.filter((b) => b.month === selectedMonth);
    const totalBudgetLimit = monthBudgets.reduce((s, b) => s + b.limitAmount, 0);
    const budgetedSpent = monthBudgets.reduce((sum, b) => {
      const catSpent = monthTxns
        .filter((t) => t.type === 'expense' && t.category === b.category)
        .reduce((s, t) => s + t.amount, 0);
      return sum + catSpent;
    }, 0);
    const budgetUtilPct = totalBudgetLimit > 0 ? (budgetedSpent / totalBudgetLimit) * 100 : 0;

    const categoryTotals = new Map<string, number>();
    monthTxns
      .filter((t) => t.type === 'expense')
      .forEach((t) => {
        categoryTotals.set(t.category, (categoryTotals.get(t.category) ?? 0) + t.amount);
      });

    const categoryData = Array.from(categoryTotals.entries())
      .map(([name, value]) => ({
        name,
        value: Number(value.toFixed(2)),
        color: CATEGORY_COLORS[name] ?? '#64748B',
      }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);

    const trendMonths = getMonthListEndingAt(selectedMonth, 6);
    const trendData = trendMonths.map((mk) => {
      const mTxns = transactions.filter((t) => t.date.startsWith(mk));
      return {
        month: formatMonthLabel(mk).split(' ')[0],
        income: Number(mTxns.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0).toFixed(2)),
        expenses: Number(mTxns.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0).toFixed(2)),
      };
    });

    const recent = [...transactions]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 6);

    const upcomingBills = bills
      .filter((b) => b.status === 'active')
      .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate))
      .slice(0, 5);

    const savingsRate = income > 0 ? ((income - expenses) / income) * 100 : 0;

    return {
      income,
      expenses,
      savings,
      totalBalance,
      totalBudgetLimit,
      budgetedSpent,
      budgetUtilPct,
      savingsRate,
      categoryData,
      trendData,
      recent,
      upcomingBills,
    };
  }, [accounts, transactions, budgets, bills, selectedMonth]);

  if (isCompletelyEmpty) {
    return (
      <div className="bg-[#0E1A2B] border border-slate-800 rounded-xl p-8 sm:p-12 text-center max-w-2xl mx-auto mt-6">
        <div className="w-12 h-12 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto mb-5">
          <Database className="w-6 h-6 text-emerald-400" />
        </div>
        <h2 className="text-2xl font-semibold text-white tracking-tight">
          Welcome to SpendWise AI
        </h2>
        <p className="text-sm text-slate-400 mt-3 leading-relaxed max-w-md mx-auto">
          Your personal ledger is clean and ready. Start by adding your first bank, cash, UPI, or credit card account — or load a starter sample workspace to explore charts, budgets, and AI insights right away.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('accounts')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#04120C] text-sm font-semibold transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add First Account
          </button>
          <button
            type="button"
            onClick={onSeedSample}
            disabled={seeding}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#132238] hover:bg-slate-800 border border-slate-700 text-slate-200 text-sm font-medium transition-colors cursor-pointer disabled:opacity-60"
          >
            {seeding ? 'Setting up workspace...' : 'Load Sample Workspace'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-400">Available balance</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-white tracking-tight">
            {formatMoney(stats.totalBalance, currency)}
          </div>
          <div className="mt-2 text-xs text-slate-500">
            Across {accounts.length} {accounts.length === 1 ? 'account' : 'accounts'}
          </div>
        </div>

        <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-400">Monthly income</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-emerald-400 tracking-tight">
            {formatMoney(stats.income, currency)}
          </div>
          <div className="mt-2 flex items-center gap-1 text-xs text-slate-500">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
            <span>{formatMonthLabel(selectedMonth)}</span>
          </div>
        </div>

        <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-400">Monthly expenses</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-rose-300 tracking-tight">
            {formatMoney(stats.expenses, currency)}
          </div>
          <div className="mt-2 flex items-center gap-1 text-xs text-slate-500">
            <TrendingDown className="w-3.5 h-3.5 text-rose-400" />
            <span>Logged outflows</span>
          </div>
        </div>

        <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-400">Monthly savings</div>
          <div
            className={`mt-2 text-2xl font-semibold font-mono tabular-nums tracking-tight ${
              stats.savings >= 0 ? 'text-white' : 'text-rose-400'
            }`}
          >
            {formatMoney(stats.savings, currency)}
          </div>
          <div className="mt-2 text-xs text-slate-500 font-mono tabular-nums">
            {stats.savingsRate.toFixed(1)}% savings rate
          </div>
        </div>

        <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Budget utilization</span>
            <span className="font-mono tabular-nums text-slate-300">
              {stats.totalBudgetLimit > 0 ? `${stats.budgetUtilPct.toFixed(0)}%` : 'Unset'}
            </span>
          </div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-white tracking-tight">
            {stats.totalBudgetLimit > 0 ? formatMoney(stats.budgetedSpent, currency, true) : '—'}
          </div>
          <div className="mt-3 h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className={`h-full transition-all ${
                stats.budgetUtilPct >= 100
                  ? 'bg-rose-500'
                  : stats.budgetUtilPct >= 80
                    ? 'bg-amber-400'
                    : 'bg-emerald-500'
              }`}
              style={{ width: `${Math.min(100, Math.max(0, stats.budgetUtilPct))}%` }}
            />
          </div>
        </div>
      </section>

      {/* Primary Charts Row */}
      <section className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
            <div>
              <h2 className="text-base font-semibold text-white">Income vs Expenses</h2>
              <p className="text-xs text-slate-400 mt-1">Six-month cashflow trend ending {formatMonthLabel(selectedMonth)}</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-400">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" />
                Income
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-sky-400 inline-block" />
                Expenses
              </span>
            </div>
          </div>

          <div className="h-[270px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stats.trendData} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                <defs>
                  <linearGradient id="swIncome" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="swExpense" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#38BDF8" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#38BDF8" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis dataKey="month" stroke="#64748B" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis
                  stroke="#64748B"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => formatMoney(Number(v), currency, true)}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0B1524',
                    borderColor: '#1E293B',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#F1F5F9',
                  }}
                  formatter={(value) => formatMoney(Number(value), currency)}
                />
                <Area type="monotone" dataKey="income" name="Income" stroke="#10B981" strokeWidth={2} fill="url(#swIncome)" />
                <Area type="monotone" dataKey="expenses" name="Expenses" stroke="#38BDF8" strokeWidth={2} fill="url(#swExpense)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-6 flex flex-col">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-white">Spending by category</h2>
            <p className="text-xs text-slate-400 mt-1">{formatMonthLabel(selectedMonth)}</p>
          </div>

          {stats.categoryData.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
              <p className="text-sm text-slate-400">No expenses logged this month.</p>
              <button
                type="button"
                onClick={onQuickAdd}
                className="mt-3 text-xs font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer"
              >
                Log first expense
              </button>
            </div>
          ) : (
            <div className="flex-1 flex flex-col">
              <div className="h-[180px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={stats.categoryData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={52}
                      outerRadius={78}
                      paddingAngle={2}
                      stroke="none"
                    >
                      {stats.categoryData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0B1524',
                        borderColor: '#1E293B',
                        borderRadius: '8px',
                        fontSize: '12px',
                        color: '#F1F5F9',
                      }}
                      formatter={(value) => formatMoney(Number(value), currency)}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 space-y-2">
                {stats.categoryData.map((c) => (
                  <div key={c.name} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-slate-300 truncate pr-2">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: c.color }} />
                      <span className="truncate">{c.name}</span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-200 shrink-0">
                      {formatMoney(c.value, currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Bottom Operational Split */}
      <section className="grid lg:grid-cols-12 gap-6">
        {/* Recent transactions */}
        <div className="lg:col-span-7 bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-white">Recent transactions</h2>
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer"
            >
              View all <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {stats.recent.length === 0 ? (
            <p className="text-sm text-slate-400 py-8 text-center">No transactions recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-800/70">
              {stats.recent.map((tx) => (
                <div key={tx.id} className="flex items-center justify-between gap-4 py-3.5">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-100 truncate">{tx.description}</div>
                    <div className="text-xs text-slate-500 mt-0.5 truncate">
                      {tx.category} · {formatShortDate(tx.date)}
                      {tx.merchant ? ` · ${tx.merchant}` : ''}
                    </div>
                  </div>
                  <div
                    className={`font-mono tabular-nums text-sm font-medium shrink-0 ${
                      tx.type === 'income'
                        ? 'text-emerald-400'
                        : tx.type === 'transfer'
                          ? 'text-sky-300'
                          : 'text-slate-100'
                    }`}
                  >
                    {tx.type === 'income' ? '+' : tx.type === 'expense' ? '-' : ''}
                    {formatMoney(tx.amount, currency)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Upcoming bills & quick AI actions */}
        <div className="lg:col-span-5 flex flex-col gap-6">
          <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-white">Upcoming bills</h2>
              <button
                type="button"
                onClick={() => onNavigate('bills')}
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer"
              >
                Manage <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {stats.upcomingBills.length === 0 ? (
              <p className="text-sm text-slate-400 py-4 text-center">No active recurring bills.</p>
            ) : (
              <div className="divide-y divide-slate-800/70">
                {stats.upcomingBills.map((bill) => {
                  const days = daysUntilDate(bill.nextDueDate);
                  const dueLabel =
                    days < 0
                      ? `Overdue by ${Math.abs(days)}d`
                      : days === 0
                        ? 'Due today'
                        : `Due in ${days}d`;
                  return (
                    <div key={bill.id} className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-100 truncate">{bill.title}</div>
                        <div
                          className={`text-xs mt-0.5 flex items-center gap-1.5 ${
                            days < 0 ? 'text-rose-400' : days <= 3 ? 'text-amber-300' : 'text-slate-500'
                          }`}
                        >
                          <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {dueLabel} · {formatShortDate(bill.nextDueDate)}
                          </span>
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-sm text-slate-200 shrink-0">
                        {formatMoney(bill.amount, currency)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-6">
            <h2 className="text-sm font-semibold text-white mb-1">Smart tools</h2>
            <p className="text-xs text-slate-400 mb-4">
              {goals.length > 0
                ? `${goals.length} active savings ${goals.length === 1 ? 'goal' : 'goals'} tracked.`
                : 'Accelerate logging and financial planning.'}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onNavigate('assistant')}
                className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-[#132238] hover:bg-slate-800 border border-slate-700/80 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                Ask AI Advisor
              </button>
              <button
                type="button"
                onClick={() => onNavigate('receipts')}
                className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-[#132238] hover:bg-slate-800 border border-slate-700/80 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
              >
                <ScanLine className="w-3.5 h-3.5 text-emerald-400" />
                Scan Receipt
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
