import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  logOut,
  OperationType,
  testFirestoreConnection,
} from './lib/firebase';
import {
  clearAiMessages,
  clearAllUserFinancialData,
  contributeToGoal,
  createAccount,
  createNotification,
  createTransactionWithBalanceUpdate,
  deleteAccount,
  deleteBudget,
  deleteNotification,
  deleteRecurringBill,
  deleteSavingsGoal,
  deleteTransactionWithBalanceRevert,
  ensureUserProfile,
  markAllNotificationsRead,
  markNotificationRead,
  markRecurringBillPaid,
  saveAiMessage,
  saveBudget,
  saveConfirmedReceipt,
  saveRecurringBill,
  saveSavingsGoal,
  seedSampleWorkspace,
  updateAccount,
  updateTransactionWithBalanceAdjust,
  updateUserProfile,
} from './lib/firestore-service';
import {
  daysUntilDate,
  formatMoney,
  formatMonthLabel,
  getCurrentMonthKey,
  shiftMonthKey,
} from './lib/finance-utils';
import type {
  AccountType,
  AiMessageRecord,
  BillFrequency,
  BillStatus,
  BudgetRecord,
  CurrencyCode,
  FinancialAccount,
  ModuleKey,
  NotificationPrefs,
  NotificationRecord,
  PaymentMethod,
  ReceiptRecord,
  RecurringBillRecord,
  SavingsGoalRecord,
  TransactionRecord,
  TransactionType,
  UserProfile,
} from './types/finance';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginScreen } from './components/LoginScreen';
import { Layout } from './components/Layout';
import { TransactionModal } from './components/TransactionModal';
import { DashboardView } from './components/modules/DashboardView';
import { TransactionsView } from './components/modules/TransactionsView';
import { AccountsView } from './components/modules/AccountsView';
import { BudgetsView } from './components/modules/BudgetsView';
import { BillsView } from './components/modules/BillsView';
import { GoalsView } from './components/modules/GoalsView';
import { AnalyticsView } from './components/modules/AnalyticsView';
import { AssistantView } from './components/modules/AssistantView';
import { ReceiptScannerView } from './components/modules/ReceiptScannerView';
import { NotificationsView } from './components/modules/NotificationsView';
import { ReportsView } from './components/modules/ReportsView';
import { SettingsView } from './components/modules/SettingsView';

function SpendWiseWorkspace() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loadingData, setLoadingData] = useState(false);

  const [activeModule, setActiveModule] = useState<ModuleKey>('dashboard');
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthKey());

  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [budgets, setBudgets] = useState<BudgetRecord[]>([]);
  const [bills, setBills] = useState<RecurringBillRecord[]>([]);
  const [goals, setGoals] = useState<SavingsGoalRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [aiMessages, setAiMessages] = useState<AiMessageRecord[]>([]);
  const [receipts, setReceipts] = useState<ReceiptRecord[]>([]);

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionRecord | null>(null);
  const [txDefaultType, setTxDefaultType] = useState<TransactionType>('expense');

  const [seeding, setSeeding] = useState(false);
  const [generatingAlerts, setGeneratingAlerts] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const showToast = useCallback((kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4200);
  }, []);

  useEffect(() => {
    testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setProfile(null);
        setAccounts([]);
        setTransactions([]);
        setBudgets([]);
        setBills([]);
        setGoals([]);
        setNotifications([]);
        setAiMessages([]);
        setReceipts([]);
        setAuthReady(true);
        return;
      }

      setLoadingData(true);
      try {
        const resolvedEmail =
          nextUser.email ||
          nextUser.providerData?.find((p) => Boolean(p.email))?.email ||
          '';
        const resolvedName =
          nextUser.displayName ||
          nextUser.providerData?.find((p) => Boolean(p.displayName))?.displayName ||
          'SpendWise Member';
        const ensured = await ensureUserProfile(
          nextUser.uid,
          resolvedEmail,
          resolvedName,
        );
        setProfile(ensured);
      } catch (err) {
        console.error('Failed to load user profile:', err);
        showToast('err', 'Could not initialize your account profile.');
      } finally {
        setAuthReady(true);
        setLoadingData(false);
      }
    });
    return unsub;
  }, [showToast]);

  // Attach real-time owner-scoped Firestore listeners once auth is ready
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;

    const unsubs: Array<() => void> = [];

    const subscribeCol = <T extends { id: string }>(
      colName: string,
      maxDocs: number,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      sortFn?: (a: T, b: T) => number,
    ) => {
      const path = `users/${uid}/${colName}`;
      const q = query(collection(db, 'users', uid, colName), where('ownerId', '==', uid), limit(maxDocs));
      const u = onSnapshot(
        q,
        (snap) => {
          const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) })) as T[];
          if (sortFn) rows.sort(sortFn);
          setter(rows);
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, path);
        },
      );
      unsubs.push(u);
    };

    subscribeCol<FinancialAccount>('accounts', 50, setAccounts, (a, b) => a.name.localeCompare(b.name));
    subscribeCol<TransactionRecord>('transactions', 400, setTransactions, (a, b) => b.date.localeCompare(a.date));
    subscribeCol<BudgetRecord>('budgets', 120, setBudgets, (a, b) => a.category.localeCompare(b.category));
    subscribeCol<RecurringBillRecord>('recurringBills', 100, setBills, (a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
    subscribeCol<SavingsGoalRecord>('savingsGoals', 50, setGoals, (a, b) => a.deadline.localeCompare(b.deadline));
    subscribeCol<NotificationRecord>('notifications', 100, setNotifications, (a, b) => {
      const ta = a.createdAt?.toMillis?.() ?? 0;
      const tb = b.createdAt?.toMillis?.() ?? 0;
      return tb - ta;
    });
    subscribeCol<AiMessageRecord>('aiConversations', 100, setAiMessages, (a, b) => {
      const ta = a.createdAt?.toMillis?.() ?? 0;
      const tb = b.createdAt?.toMillis?.() ?? 0;
      return ta - tb;
    });
    subscribeCol<ReceiptRecord>('receipts', 100, setReceipts, (a, b) => b.date.localeCompare(a.date));

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, uid]);

  const currency: CurrencyCode = profile?.currency ?? 'INR';
  const unreadCount = notifications.filter((n) => !n.read).length;

  const openQuickAdd = (type: TransactionType = 'expense') => {
    setEditingTx(null);
    setTxDefaultType(type);
    setTxModalOpen(true);
  };

  const handleTxSubmit = async (data: {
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
  }) => {
    if (!uid) return;
    if (editingTx) {
      await updateTransactionWithBalanceAdjust(uid, editingTx, data);
      showToast('ok', 'Transaction updated and balances adjusted.');
    } else {
      await createTransactionWithBalanceUpdate(uid, data);
      showToast('ok', data.type === 'transfer' ? 'Account transfer completed.' : 'Transaction saved.');
    }
  };

  const handleDeleteTx = async (tx: TransactionRecord) => {
    if (!uid) return;
    await deleteTransactionWithBalanceRevert(uid, tx);
    showToast('ok', 'Transaction removed and balance reverted.');
  };

  const handleSeedSample = async () => {
    if (!uid) return;
    setSeeding(true);
    try {
      await seedSampleWorkspace(uid, currency);
      setProfile((prev) => (prev ? { ...prev, seededDemo: true } : prev));
      showToast('ok', 'Starter sample workspace created with accounts, transactions, budgets, bills, and goals.');
    } catch {
      showToast('err', 'Unable to load sample data right now.');
    } finally {
      setSeeding(false);
    }
  };

  const handleGenerateAlerts = async () => {
    if (!uid || !profile) return;
    setGeneratingAlerts(true);
    try {
      const existingKeys = new Set(notifications.map((n) => n.dedupeKey));
      let created = 0;

      // 1. Overdue and upcoming bill alerts
      for (const bill of bills) {
        if (bill.status !== 'active' || !bill.autoRemind) continue;
        const days = daysUntilDate(bill.nextDueDate);
        if (days < 0 && profile.notifications.overdueAlerts) {
          const key = `overdue_${bill.id}_${bill.nextDueDate}`;
          if (!existingKeys.has(key)) {
            const added = await createNotification(uid, {
              type: 'overdue_payment',
              title: `Overdue bill: ${bill.title}`,
              message: `${formatMoney(bill.amount, currency)} was due on ${bill.nextDueDate} (${Math.abs(days)} days ago).`,
              severity: 'critical',
              relatedId: bill.id,
              dedupeKey: key,
            });
            if (added) created++;
          }
        } else if (days >= 0 && days <= Math.max(bill.reminderDays, profile.notifications.reminderDaysBefore) && profile.notifications.billReminders) {
          const key = `bill_${bill.id}_${bill.nextDueDate}`;
          if (!existingKeys.has(key)) {
            const added = await createNotification(uid, {
              type: 'bill_reminder',
              title: `Upcoming bill: ${bill.title}`,
              message: `${formatMoney(bill.amount, currency)} is due ${days === 0 ? 'today' : `in ${days} days`} (${bill.nextDueDate}).`,
              severity: 'warning',
              relatedId: bill.id,
              dedupeKey: key,
            });
            if (added) created++;
          }
        }
      }

      // 2. Budget warnings for selected month
      if (profile.notifications.budgetAlerts) {
        const monthTxns = transactions.filter((t) => t.type === 'expense' && t.date.startsWith(selectedMonth));
        for (const b of budgets.filter((item) => item.month === selectedMonth)) {
          const spent = monthTxns.filter((t) => t.category === b.category).reduce((s, t) => s + t.amount, 0);
          const pct = b.limitAmount > 0 ? (spent / b.limitAmount) * 100 : 0;
          if (pct >= 100) {
            const key = `budget_over_${b.id}_${selectedMonth}`;
            if (!existingKeys.has(key)) {
              const added = await createNotification(uid, {
                type: 'budget_alert',
                title: `Budget exceeded: ${b.category}`,
                message: `You spent ${formatMoney(spent, currency)} of your ${formatMoney(b.limitAmount, currency)} limit (${pct.toFixed(0)}%) in ${formatMonthLabel(selectedMonth)}.`,
                severity: 'critical',
                relatedId: b.id,
                dedupeKey: key,
              });
              if (added) created++;
            }
          } else if (pct >= b.alertThreshold) {
            const key = `budget_warn_${b.id}_${selectedMonth}`;
            if (!existingKeys.has(key)) {
              const added = await createNotification(uid, {
                type: 'budget_alert',
                title: `Budget warning: ${b.category}`,
                message: `You have reached ${pct.toFixed(0)}% of your ${formatMoney(b.limitAmount, currency)} limit in ${formatMonthLabel(selectedMonth)}.`,
                severity: 'warning',
                relatedId: b.id,
                dedupeKey: key,
              });
              if (added) created++;
            }
          }
        }
      }

      // 3. Monthly summary alert
      if (profile.notifications.monthlySummary && transactions.length > 0) {
        const key = `summary_${selectedMonth}`;
        if (!existingKeys.has(key)) {
          const monthTxns = transactions.filter((t) => t.date.startsWith(selectedMonth));
          const inc = monthTxns.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
          const exp = monthTxns.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
          const added = await createNotification(uid, {
            type: 'monthly_summary',
            title: `${formatMonthLabel(selectedMonth)} summary`,
            message: `Income ${formatMoney(inc, currency)}, Expenses ${formatMoney(exp, currency)}, Net Savings ${formatMoney(inc - exp, currency)}.`,
            severity: 'info',
            relatedId: selectedMonth,
            dedupeKey: key,
          });
          if (added) created++;
        }
      }

      showToast('ok', created > 0 ? `Generated ${created} new ${created === 1 ? 'alert' : 'alerts'}.` : 'All alerts are already up to date.');
    } catch {
      showToast('err', 'Unable to refresh alerts.');
    } finally {
      setGeneratingAlerts(false);
    }
  };

  if (!authReady || loadingData) {
    return (
      <div className="min-h-screen bg-[#08101C] text-slate-300 flex items-center justify-center">
        <div className="text-sm font-medium tracking-wide">Loading SpendWise AI...</div>
      </div>
    );
  }

  if (!user || !profile) {
    return <LoginScreen />;
  }

  return (
    <>
      <Layout
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        selectedMonth={selectedMonth}
        onShiftMonth={(delta) => setSelectedMonth((prev) => shiftMonthKey(prev, delta))}
        unreadCount={unreadCount}
        userName={profile.displayName}
        userEmail={profile.email}
        onSignOut={() => logOut()}
        onQuickAddTransaction={() => openQuickAdd('expense')}
      >
        {toast && (
          <div
            role="status"
            className={`mb-5 px-4 py-3 rounded-lg border text-sm ${
              toast.kind === 'ok'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            }`}
          >
            {toast.text}
          </div>
        )}

        {activeModule === 'dashboard' && (
          <DashboardView
            currency={currency}
            selectedMonth={selectedMonth}
            accounts={accounts}
            transactions={transactions}
            budgets={budgets}
            bills={bills}
            goals={goals}
            onNavigate={setActiveModule}
            onQuickAdd={() => openQuickAdd('expense')}
            onSeedSample={handleSeedSample}
            seeding={seeding}
          />
        )}

        {activeModule === 'transactions' && (
          <TransactionsView
            currency={currency}
            transactions={transactions}
            accounts={accounts}
            onAdd={() => openQuickAdd('expense')}
            onEdit={(tx) => {
              setEditingTx(tx);
              setTxModalOpen(true);
            }}
            onDelete={handleDeleteTx}
          />
        )}

        {activeModule === 'accounts' && (
          <AccountsView
            currency={currency}
            accounts={accounts}
            onCreateAccount={async (input: {
              name: string;
              type: AccountType;
              institution: string;
              balance: number;
              creditLimit: number;
              lastFour: string;
              currency: CurrencyCode;
            }) => {
              await createAccount(uid!, input);
              showToast('ok', `Added ${input.name}.`);
            }}
            onUpdateAccount={async (id, input) => {
              await updateAccount(uid!, id, input);
              showToast('ok', 'Account updated.');
            }}
            onDeleteAccount={async (id) => {
              const linkedCount = transactions.filter((t) => t.accountId === id || t.toAccountId === id).length;
              if (linkedCount > 0) {
                showToast(
                  'err',
                  `Cannot remove this account while ${linkedCount} ${linkedCount === 1 ? 'transaction references' : 'transactions reference'} it. Reassign or delete those entries first.`,
                );
                return;
              }
              await deleteAccount(uid!, id);
              showToast('ok', 'Account removed.');
            }}
            onOpenTransfer={() => openQuickAdd('transfer')}
          />
        )}

        {activeModule === 'budgets' && (
          <BudgetsView
            currency={currency}
            selectedMonth={selectedMonth}
            budgets={budgets}
            transactions={transactions}
            onSaveBudget={async (input) => {
              await saveBudget(uid!, input);
              showToast('ok', `Saved budget for ${input.category}.`);
            }}
            onDeleteBudget={async (id) => {
              await deleteBudget(uid!, id);
              showToast('ok', 'Budget removed.');
            }}
          />
        )}

        {activeModule === 'bills' && (
          <BillsView
            currency={currency}
            bills={bills}
            accounts={accounts}
            onSaveBill={async (input: {
              id?: string;
              title: string;
              amount: number;
              category: string;
              frequency: BillFrequency;
              nextDueDate: string;
              accountId: string;
              paymentMethod: PaymentMethod;
              status: BillStatus;
              reminderDays: number;
              autoRemind: boolean;
            }) => {
              await saveRecurringBill(uid!, input);
              showToast('ok', input.id ? 'Recurring bill updated.' : 'Recurring bill added.');
            }}
            onMarkPaid={async (bill, accId) => {
              await markRecurringBillPaid(uid!, bill, accId);
              showToast('ok', `${bill.title} marked paid and next due date advanced.`);
            }}
            onDeleteBill={async (id) => {
              await deleteRecurringBill(uid!, id);
              showToast('ok', 'Recurring bill removed.');
            }}
          />
        )}

        {activeModule === 'goals' && (
          <GoalsView
            currency={currency}
            goals={goals}
            accounts={accounts}
            onSaveGoal={async (input) => {
              await saveSavingsGoal(uid!, input);
              showToast('ok', input.id ? 'Savings goal updated.' : 'Savings goal created.');
            }}
            onContribute={async (goal, amt, accId, method) => {
              await contributeToGoal(uid!, goal, amt, accId, method);
              showToast('ok', `Added ${formatMoney(amt, currency)} to ${goal.name}.`);
            }}
            onDeleteGoal={async (id) => {
              await deleteSavingsGoal(uid!, id);
              showToast('ok', 'Savings goal removed.');
            }}
          />
        )}

        {activeModule === 'analytics' && (
          <AnalyticsView
            currency={currency}
            selectedMonth={selectedMonth}
            transactions={transactions}
          />
        )}

        {activeModule === 'assistant' && (
          <AssistantView
            currency={currency}
            selectedMonth={selectedMonth}
            accounts={accounts}
            transactions={transactions}
            budgets={budgets}
            bills={bills}
            goals={goals}
            messages={aiMessages}
            onSaveMessage={async (role, content) => {
              await saveAiMessage(uid!, role, content);
            }}
            onClearMessages={async () => {
              await clearAiMessages(uid!, aiMessages);
              showToast('ok', 'Conversation cleared.');
            }}
          />
        )}

        {activeModule === 'receipts' && (
          <ReceiptScannerView
            currency={currency}
            accounts={accounts}
            receipts={receipts}
            onConfirmSave={async (input) => {
              await saveConfirmedReceipt(uid!, input);
              showToast('ok', 'Receipt saved to transactions ledger.');
            }}
          />
        )}

        {activeModule === 'notifications' && (
          <NotificationsView
            notifications={notifications}
            onMarkRead={async (id, read) => {
              await markNotificationRead(uid!, id, read);
            }}
            onMarkAllRead={async () => {
              await markAllNotificationsRead(uid!, notifications);
              showToast('ok', 'All notifications marked read.');
            }}
            onDelete={async (id) => {
              await deleteNotification(uid!, id);
            }}
            onGenerateAlerts={handleGenerateAlerts}
            generating={generatingAlerts}
          />
        )}

        {activeModule === 'reports' && (
          <ReportsView
            userName={profile.displayName}
            currency={currency}
            selectedMonth={selectedMonth}
            accounts={accounts}
            transactions={transactions}
            budgets={budgets}
            bills={bills}
            goals={goals}
          />
        )}

        {activeModule === 'settings' && (
          <SettingsView
            profile={profile}
            hasAnyData={accounts.length > 0 || transactions.length > 0}
            onSaveProfile={async (updates: {
              displayName: string;
              currency: CurrencyCode;
              monthlyIncomeTarget: number;
              notifications: NotificationPrefs;
            }) => {
              await updateUserProfile(uid!, updates);
              setProfile((prev) => (prev ? { ...prev, ...updates } : prev));
            }}
            onSeedSample={handleSeedSample}
            onClearAllData={async () => {
              await clearAllUserFinancialData(uid!);
              setProfile((prev) => (prev ? { ...prev, seededDemo: false } : prev));
            }}
            onSignOut={() => logOut()}
          />
        )}
      </Layout>

      <TransactionModal
        open={txModalOpen}
        onClose={() => {
          setTxModalOpen(false);
          setEditingTx(null);
        }}
        accounts={accounts}
        existingTransactions={transactions}
        currency={currency}
        editing={editingTx}
        defaultType={txDefaultType}
        onSubmit={handleTxSubmit}
      />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SpendWiseWorkspace />
    </ErrorBoundary>
  );
}
