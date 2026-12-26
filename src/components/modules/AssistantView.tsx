import React, { useMemo, useRef, useState } from 'react';
import { Send, Trash2, BotMessageSquare, Sparkles } from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import { formatMonthLabel, getMonthListEndingAt } from '../../lib/finance-utils';
import type {
  AiMessageRecord,
  BudgetRecord,
  CurrencyCode,
  FinancialAccount,
  RecurringBillRecord,
  SavingsGoalRecord,
  TransactionRecord,
} from '../../types/finance';

interface AssistantViewProps {
  currency: CurrencyCode;
  selectedMonth: string;
  accounts: FinancialAccount[];
  transactions: TransactionRecord[];
  budgets: BudgetRecord[];
  bills: RecurringBillRecord[];
  goals: SavingsGoalRecord[];
  messages: AiMessageRecord[];
  onSaveMessage: (role: 'user' | 'assistant', content: string) => Promise<void>;
  onClearMessages: () => Promise<void>;
}

const SUGGESTED_PROMPTS = [
  'Give me a complete monthly summary for this month.',
  'Where am I overspending compared to my budgets?',
  'Analyze my spending patterns and suggest 3 ways to save more.',
  'Which upcoming bills should I plan for first?',
];

export function AssistantView({
  currency,
  selectedMonth,
  accounts,
  transactions,
  budgets,
  bills,
  goals,
  messages,
  onSaveMessage,
  onClearMessages,
}: AssistantViewProps) {
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  const financialContext = useMemo(() => {
    const monthTxns = transactions.filter((t) => t.date.startsWith(selectedMonth));
    const monthlyIncome = monthTxns.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
    const monthlyExpenses = monthTxns.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
    const monthlySavings = monthlyIncome - monthlyExpenses;
    const totalBalance = accounts.reduce((s, a) => s + a.balance, 0);

    const monthBudgets = budgets.filter((b) => b.month === selectedMonth);
    const totalLimit = monthBudgets.reduce((s, b) => s + b.limitAmount, 0);
    const budgetedSpent = monthBudgets.reduce(
      (sum, b) => sum + monthTxns.filter((t) => t.type === 'expense' && t.category === b.category).reduce((s, t) => s + t.amount, 0),
      0,
    );

    const catMap = new Map<string, number>();
    monthTxns.filter((t) => t.type === 'expense').forEach((t) => {
      catMap.set(t.category, (catMap.get(t.category) ?? 0) + t.amount);
    });
    const budgetMap = new Map(monthBudgets.map((b) => [b.category, b.limitAmount]));
    const topCategories = Array.from(catMap.entries())
      .map(([category, spent]) => ({
        category,
        spent: Number(spent.toFixed(2)),
        budgetLimit: budgetMap.get(category),
      }))
      .sort((a, b) => b.spent - a.spent)
      .slice(0, 12);

    const monthlyTrend = getMonthListEndingAt(selectedMonth, 6).map((mk) => {
      const mTx = transactions.filter((t) => t.date.startsWith(mk));
      return {
        month: formatMonthLabel(mk),
        income: Number(mTx.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0).toFixed(2)),
        expenses: Number(mTx.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0).toFixed(2)),
      };
    });

    return {
      currency,
      selectedMonth,
      monthlyIncome: Number(monthlyIncome.toFixed(2)),
      monthlyExpenses: Number(monthlyExpenses.toFixed(2)),
      monthlySavings: Number(monthlySavings.toFixed(2)),
      totalBalance: Number(totalBalance.toFixed(2)),
      budgetUtilizationPct: totalLimit > 0 ? Number(((budgetedSpent / totalLimit) * 100).toFixed(1)) : 0,
      topCategories,
      accounts: accounts.slice(0, 15).map((a) => ({ name: a.name, type: a.type, balance: a.balance })),
      upcomingBills: bills
        .filter((b) => b.status === 'active')
        .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate))
        .slice(0, 10)
        .map((b) => ({ title: b.title, amount: b.amount, nextDueDate: b.nextDueDate, frequency: b.frequency })),
      goals: goals.slice(0, 10).map((g) => ({
        name: g.name,
        currentAmount: g.currentAmount,
        targetAmount: g.targetAmount,
        deadline: g.deadline,
      })),
      recentTransactions: [...transactions]
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 20)
        .map((t) => ({
          date: t.date,
          type: t.type,
          category: t.category,
          description: t.description.slice(0, 120),
          amount: t.amount,
        })),
      monthlyTrend,
    };
  }, [currency, selectedMonth, accounts, transactions, budgets, bills, goals]);

  const sendPrompt = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setError('');
    setInput('');
    setSending(true);

    try {
      await onSaveMessage('user', trimmed);
      const historyPayload = messages.slice(-8).map((m) => ({ role: m.role, content: m.content }));
      const res = await authFetch('/api/ai/assistant', {
        method: 'POST',
        body: JSON.stringify({
          message: trimmed,
          history: historyPayload,
          financialContext,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'AI Assistant could not respond.');
      }
      await onSaveMessage('assistant', data.reply);
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI Financial Assistant.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-11rem)] min-h-[520px] bg-[#0E1A2B] border border-slate-800/90 rounded-xl overflow-hidden">
      <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-800/80">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
            <BotMessageSquare className="w-5 h-5 text-emerald-400" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-white">AI Financial Assistant</h2>
            <p className="text-xs text-slate-400">
              Analyzes your verified {formatMonthLabel(selectedMonth)} ledger in {currency}
            </p>
          </div>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={onClearMessages}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-slate-400 hover:text-rose-300 hover:bg-slate-800 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear chat
          </button>
        )}
      </div>

      {/* Chat feed */}
      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {messages.length === 0 ? (
          <div className="max-w-xl mx-auto py-8 text-center">
            <Sparkles className="w-8 h-8 text-emerald-400 mx-auto mb-3" />
            <h3 className="text-lg font-semibold text-white">Ask about your finances</h3>
            <p className="text-sm text-slate-400 mt-1.5 mb-6">
              Get real calculations from your income, expenses, budgets, accounts, recurring bills, and savings goals.
            </p>
            <div className="grid sm:grid-cols-2 gap-2.5 text-left">
              {SUGGESTED_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => sendPrompt(prompt)}
                  className="p-3.5 rounded-lg bg-[#08101C] hover:bg-slate-800/80 border border-slate-800 text-xs text-slate-200 transition-colors cursor-pointer"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[85%] sm:max-w-[75%] px-4 py-3 rounded-xl text-sm leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-emerald-500 text-[#04120C] font-medium'
                    : 'bg-[#08101C] border border-slate-800 text-slate-200'
                }`}
              >
                {m.content}
              </div>
            </div>
          ))
        )}

        {sending && (
          <div className="flex justify-start">
            <div className="px-4 py-3 rounded-xl bg-[#08101C] border border-slate-800 text-sm text-slate-400">
              Analyzing your financial ledger...
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {error && (
        <div role="alert" className="mx-5 mb-3 px-4 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
          {error}
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendPrompt(input);
        }}
        className="p-4 border-t border-slate-800/80 flex items-center gap-3 bg-[#0B1524]"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={sending}
          placeholder="Ask about spending trends, monthly summary, or budget optimization..."
          className="flex-1 px-4 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-[#04120C] text-sm font-semibold transition-colors cursor-pointer shrink-0"
        >
          <Send className="w-4 h-4" />
          <span className="hidden sm:inline">Send</span>
        </button>
      </form>
    </div>
  );
}
