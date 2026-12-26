import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  LineChart,
  Line,
} from 'recharts';
import {
  CATEGORY_COLORS,
  formatMoney,
  formatMonthLabel,
  getMonthListEndingAt,
} from '../../lib/finance-utils';
import type { CurrencyCode, TransactionRecord } from '../../types/finance';

interface AnalyticsViewProps {
  currency: CurrencyCode;
  selectedMonth: string;
  transactions: TransactionRecord[];
}

export function AnalyticsView({ currency, selectedMonth, transactions }: AnalyticsViewProps) {
  const analytics = useMemo(() => {
    const months = getMonthListEndingAt(selectedMonth, 6);
    const monthlySeries = months.map((mk) => {
      const mTxns = transactions.filter((t) => t.date.startsWith(mk));
      const income = mTxns.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
      const expenses = mTxns.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
      const savings = income - expenses;
      return {
        month: formatMonthLabel(mk).split(' ')[0],
        fullLabel: formatMonthLabel(mk),
        income: Number(income.toFixed(2)),
        expenses: Number(expenses.toFixed(2)),
        savings: Number(savings.toFixed(2)),
      };
    });

    const curr = monthlySeries[monthlySeries.length - 1] ?? { income: 0, expenses: 0, savings: 0 };
    const prev = monthlySeries[monthlySeries.length - 2] ?? { income: 0, expenses: 0, savings: 0 };

    const pctChange = (nowVal: number, prevVal: number) =>
      prevVal > 0 ? ((nowVal - prevVal) / prevVal) * 100 : null;

    const categoryTotals = new Map<string, number>();
    transactions
      .filter((t) => t.type === 'expense' && t.date.startsWith(selectedMonth))
      .forEach((t) => {
        categoryTotals.set(t.category, (categoryTotals.get(t.category) ?? 0) + t.amount);
      });

    const totalMonthExpenses = Array.from(categoryTotals.values()).reduce((s, v) => s + v, 0);
    const categories = Array.from(categoryTotals.entries())
      .map(([category, amount]) => ({
        category,
        amount: Number(amount.toFixed(2)),
        share: totalMonthExpenses > 0 ? (amount / totalMonthExpenses) * 100 : 0,
        color: CATEGORY_COLORS[category] ?? '#64748B',
      }))
      .sort((a, b) => b.amount - a.amount);

    const avgMonthlyIncome = monthlySeries.reduce((s, m) => s + m.income, 0) / monthlySeries.length;
    const avgMonthlyExpense = monthlySeries.reduce((s, m) => s + m.expenses, 0) / monthlySeries.length;

    return {
      monthlySeries,
      curr,
      prev,
      incomeDelta: pctChange(curr.income, prev.income),
      expenseDelta: pctChange(curr.expenses, prev.expenses),
      categories,
      avgMonthlyIncome,
      avgMonthlyExpense,
      savingsRate: curr.income > 0 ? (curr.savings / curr.income) * 100 : 0,
    };
  }, [transactions, selectedMonth]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-white">Financial analytics</h2>
        <p className="text-sm text-slate-400 mt-1">
          Monthly comparisons, net savings velocity, and category breakdowns through {formatMonthLabel(selectedMonth)}.
        </p>
      </div>

      {/* Comparative metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-400">6-mo avg income</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-emerald-400">
            {formatMoney(analytics.avgMonthlyIncome, currency)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            {analytics.incomeDelta === null
              ? 'No prior month baseline'
              : `${analytics.incomeDelta >= 0 ? '+' : ''}${analytics.incomeDelta.toFixed(1)}% vs prior month`}
          </div>
        </div>
        <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-400">6-mo avg expenses</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-sky-300">
            {formatMoney(analytics.avgMonthlyExpense, currency)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            {analytics.expenseDelta === null
              ? 'No prior month baseline'
              : `${analytics.expenseDelta >= 0 ? '+' : ''}${analytics.expenseDelta.toFixed(1)}% vs prior month`}
          </div>
        </div>
        <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-400">Current savings rate</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-white">
            {analytics.savingsRate.toFixed(1)}%
          </div>
          <div className="mt-1.5 text-xs text-slate-500">Target benchmark: 20%</div>
        </div>
        <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-400">Top spending category</div>
          <div className="mt-2 text-xl font-semibold text-white truncate">
            {analytics.categories[0]?.category ?? '—'}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
            {analytics.categories[0]
              ? `${formatMoney(analytics.categories[0].amount, currency)} (${analytics.categories[0].share.toFixed(0)}%)`
              : 'No expenses logged'}
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-6">
          <h3 className="text-base font-semibold text-white">Income vs expenses comparison</h3>
          <p className="text-xs text-slate-400 mt-1 mb-5">Month-over-month bar comparison</p>
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.monthlySeries} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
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
                  formatter={(v) => formatMoney(Number(v), currency)}
                />
                <Bar dataKey="income" name="Income" fill="#10B981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expenses" name="Expenses" fill="#38BDF8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-6">
          <h3 className="text-base font-semibold text-white">Net monthly savings</h3>
          <p className="text-xs text-slate-400 mt-1 mb-5">Income minus expenses per month</p>
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={analytics.monthlySeries} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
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
                  formatter={(v) => formatMoney(Number(v), currency)}
                />
                <Line
                  type="monotone"
                  dataKey="savings"
                  name="Net Savings"
                  stroke="#34D399"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#10B981' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Category Table Breakdown */}
      <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-6">
        <h3 className="text-base font-semibold text-white mb-1">
          Category-wise spending · {formatMonthLabel(selectedMonth)}
        </h3>
        <p className="text-xs text-slate-400 mb-5">Exact share of total monthly expenses</p>
        {analytics.categories.length === 0 ? (
          <p className="text-sm text-slate-400 py-8 text-center">No expenses recorded in this month.</p>
        ) : (
          <div className="space-y-4">
            {analytics.categories.map((c) => (
              <div key={c.category}>
                <div className="flex items-center justify-between text-sm mb-1.5">
                  <span className="text-slate-200 font-medium">{c.category}</span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {formatMoney(c.amount, currency)}{' '}
                    <span className="text-xs text-slate-500">({c.share.toFixed(1)}%)</span>
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${c.share}%`, backgroundColor: c.color }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
