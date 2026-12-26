import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  increment,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { advanceDueDate, getCurrentMonthKey, getTodayIso, roundMoney, safeId, safeKeyId, shiftMonthKey } from './finance-utils';
import type {
  AccountType,
  AiMessageRecord,
  BillFrequency,
  BillStatus,
  BudgetRecord,
  CurrencyCode,
  FinancialAccount,
  NotificationPrefs,
  NotificationRecord,
  NotificationSeverity,
  NotificationType,
  PaymentMethod,
  ReceiptRecord,
  RecurringBillRecord,
  SavingsGoalRecord,
  TransactionRecord,
  TransactionSource,
  TransactionType,
  UserProfile,
} from '../types/finance';

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  billReminders: true,
  budgetAlerts: true,
  overdueAlerts: true,
  monthlySummary: true,
  reminderDaysBefore: 5,
};

function sanitizeStr(val: string, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function sanitizeAmount(val: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) throw new Error('Invalid numeric amount.');
  return roundMoney(n);
}

export async function ensureUserProfile(
  uid: string,
  email: string,
  displayName: string,
): Promise<UserProfile> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }

    const profile: UserProfile = {
      ownerId: uid,
      email: sanitizeStr(email || 'user@spendwise.app', 254),
      displayName: sanitizeStr(displayName || 'SpendWise Member', 100),
      currency: 'INR',
      monthlyIncomeTarget: 0,
      notifications: { ...DEFAULT_NOTIFICATION_PREFS },
      seededDemo: false,
    };

    await setDoc(ref, {
      ...profile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  updates: {
    displayName: string;
    currency: CurrencyCode;
    monthlyIncomeTarget: number;
    notifications: NotificationPrefs;
  },
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: sanitizeStr(updates.displayName, 100) || 'SpendWise Member',
      currency: updates.currency,
      monthlyIncomeTarget: Math.max(0, Math.min(1_000_000_000, sanitizeAmount(updates.monthlyIncomeTarget))),
      notifications: {
        billReminders: Boolean(updates.notifications.billReminders),
        budgetAlerts: Boolean(updates.notifications.budgetAlerts),
        overdueAlerts: Boolean(updates.notifications.overdueAlerts),
        monthlySummary: Boolean(updates.notifications.monthlySummary),
        reminderDaysBefore: Math.max(0, Math.min(30, Math.round(updates.notifications.reminderDaysBefore))),
      },
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createAccount(
  uid: string,
  input: {
    name: string;
    type: AccountType;
    institution: string;
    balance: number;
    creditLimit: number;
    lastFour: string;
    currency: CurrencyCode;
  },
): Promise<string> {
  const id = safeId('acc');
  const path = `users/${uid}/accounts/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'accounts', id), {
      ownerId: uid,
      name: sanitizeStr(input.name, 80),
      type: input.type,
      institution: sanitizeStr(input.institution, 80),
      balance: Math.max(-1_000_000_000, Math.min(1_000_000_000, sanitizeAmount(input.balance))),
      creditLimit: Math.max(0, Math.min(1_000_000_000, sanitizeAmount(input.creditLimit))),
      lastFour: sanitizeStr(input.lastFour, 8),
      currency: input.currency,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAccount(
  uid: string,
  accountId: string,
  input: {
    name: string;
    type: AccountType;
    institution: string;
    balance: number;
    creditLimit: number;
    lastFour: string;
    currency: CurrencyCode;
  },
): Promise<void> {
  const path = `users/${uid}/accounts/${accountId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'accounts', accountId), {
      name: sanitizeStr(input.name, 80),
      type: input.type,
      institution: sanitizeStr(input.institution, 80),
      balance: Math.max(-1_000_000_000, Math.min(1_000_000_000, sanitizeAmount(input.balance))),
      creditLimit: Math.max(0, Math.min(1_000_000_000, sanitizeAmount(input.creditLimit))),
      lastFour: sanitizeStr(input.lastFour, 8),
      currency: input.currency,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAccount(uid: string, accountId: string): Promise<void> {
  const path = `users/${uid}/accounts/${accountId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'accounts', accountId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function getBalanceDeltaForTx(type: TransactionType, amount: number): number {
  if (type === 'income') return amount;
  if (type === 'expense') return -amount;
  return -amount; // transfer source account loses amount
}

export async function createTransactionWithBalanceUpdate(
  uid: string,
  input: {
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
    source?: TransactionSource;
  },
): Promise<string> {
  const id = safeId('txn');
  const amount = sanitizeAmount(input.amount);
  if (amount <= 0) throw new Error('Transaction amount must be greater than zero.');
  if (input.type === 'transfer' && (!input.toAccountId || input.toAccountId === input.accountId)) {
    throw new Error('Select two different accounts for a transfer.');
  }

  const path = `users/${uid}/transactions/${id}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid, 'transactions', id), {
      ownerId: uid,
      type: input.type,
      amount,
      category: sanitizeStr(input.category, 50) || (input.type === 'transfer' ? 'Account Transfer' : 'Other Expense'),
      description: sanitizeStr(input.description, 200),
      merchant: sanitizeStr(input.merchant, 120),
      date: input.date,
      accountId: input.accountId,
      toAccountId: input.type === 'transfer' ? sanitizeStr(input.toAccountId || '', 128) : '',
      paymentMethod: input.paymentMethod,
      notes: sanitizeStr(input.notes, 500),
      source: input.source || (input.type === 'transfer' ? 'transfer' : 'manual'),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const sourceDelta = getBalanceDeltaForTx(input.type, amount);
    batch.update(doc(db, 'users', uid, 'accounts', input.accountId), {
      balance: increment(sourceDelta),
      updatedAt: serverTimestamp(),
    });

    if (input.type === 'transfer' && input.toAccountId) {
      batch.update(doc(db, 'users', uid, 'accounts', input.toAccountId), {
        balance: increment(amount),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTransactionWithBalanceAdjust(
  uid: string,
  oldTx: TransactionRecord,
  input: {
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
  },
): Promise<void> {
  const amount = sanitizeAmount(input.amount);
  if (amount <= 0) throw new Error('Transaction amount must be greater than zero.');
  if (input.type === 'transfer' && (!input.toAccountId || input.toAccountId === input.accountId)) {
    throw new Error('Select two different accounts for a transfer.');
  }

  const path = `users/${uid}/transactions/${oldTx.id}`;
  try {
    await runTransaction(db, async (tx) => {
      const txRef = doc(db, 'users', uid, 'transactions', oldTx.id);
      const txSnap = await tx.get(txRef);
      if (!txSnap.exists()) {
        throw new Error('This transaction no longer exists.');
      }
      const stored = txSnap.data() as TransactionRecord;

      const adjustments = new Map<string, number>();
      const addAdj = (accId: string, delta: number) => {
        if (!accId || delta === 0) return;
        adjustments.set(accId, roundMoney((adjustments.get(accId) ?? 0) + delta));
      };

      // Reverse actual stored transaction (prevents stale-state drift)
      addAdj(stored.accountId, -getBalanceDeltaForTx(stored.type, stored.amount));
      if (stored.type === 'transfer' && stored.toAccountId) {
        addAdj(stored.toAccountId, -stored.amount);
      }

      // Apply updated transaction
      addAdj(input.accountId, getBalanceDeltaForTx(input.type, amount));
      if (input.type === 'transfer' && input.toAccountId) {
        addAdj(input.toAccountId, amount);
      }

      tx.update(txRef, {
        type: input.type,
        amount,
        category: sanitizeStr(input.category, 50),
        description: sanitizeStr(input.description, 200),
        merchant: sanitizeStr(input.merchant, 120),
        date: input.date,
        accountId: input.accountId,
        toAccountId: input.type === 'transfer' ? sanitizeStr(input.toAccountId || '', 128) : '',
        paymentMethod: input.paymentMethod,
        notes: sanitizeStr(input.notes, 500),
        updatedAt: serverTimestamp(),
      });

      adjustments.forEach((delta, accId) => {
        if (delta !== 0) {
          tx.update(doc(db, 'users', uid, 'accounts', accId), {
            balance: increment(delta),
            updatedAt: serverTimestamp(),
          });
        }
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'This transaction no longer exists.') throw error;
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTransactionWithBalanceRevert(
  uid: string,
  txRecord: TransactionRecord,
): Promise<void> {
  const path = `users/${uid}/transactions/${txRecord.id}`;
  try {
    await runTransaction(db, async (tx) => {
      const txRef = doc(db, 'users', uid, 'transactions', txRecord.id);
      const txSnap = await tx.get(txRef);
      if (!txSnap.exists()) {
        return; // Already deleted — avoid double-reverting balances
      }
      const stored = txSnap.data() as TransactionRecord;

      tx.delete(txRef);
      tx.update(doc(db, 'users', uid, 'accounts', stored.accountId), {
        balance: increment(-getBalanceDeltaForTx(stored.type, stored.amount)),
        updatedAt: serverTimestamp(),
      });
      if (stored.type === 'transfer' && stored.toAccountId) {
        tx.update(doc(db, 'users', uid, 'accounts', stored.toAccountId), {
          balance: increment(-stored.amount),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveBudget(
  uid: string,
  input: {
    id?: string;
    category: string;
    month: string;
    limitAmount: number;
    alertThreshold: number;
  },
): Promise<string> {
  const limitAmount = sanitizeAmount(input.limitAmount);
  if (limitAmount <= 0) throw new Error('Budget limit must be greater than zero.');
  const cleanCategory = sanitizeStr(input.category, 50);
  // Deterministic doc ID per (month, category) prevents duplicate budgets for the same category in a month
  const id = input.id || safeKeyId(`bgt_${input.month}_${cleanCategory}`);
  const path = `users/${uid}/budgets/${id}`;
  try {
    const ref = doc(db, 'users', uid, 'budgets', id);
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const safeThreshold = Math.max(10, Math.min(100, Math.round(input.alertThreshold)));
      if (snap.exists()) {
        tx.update(ref, {
          category: cleanCategory,
          month: input.month,
          limitAmount,
          alertThreshold: safeThreshold,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(ref, {
          ownerId: uid,
          category: cleanCategory,
          month: input.month,
          limitAmount,
          alertThreshold: safeThreshold,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteBudget(uid: string, budgetId: string): Promise<void> {
  const path = `users/${uid}/budgets/${budgetId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'budgets', budgetId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveRecurringBill(
  uid: string,
  input: {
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
  },
): Promise<string> {
  const amount = sanitizeAmount(input.amount);
  if (amount <= 0) throw new Error('Bill amount must be greater than zero.');
  const id = input.id || safeId('bill');
  const path = `users/${uid}/recurringBills/${id}`;
  try {
    if (input.id) {
      await updateDoc(doc(db, 'users', uid, 'recurringBills', id), {
        title: sanitizeStr(input.title, 100),
        amount,
        category: sanitizeStr(input.category, 50),
        frequency: input.frequency,
        nextDueDate: input.nextDueDate,
        accountId: sanitizeStr(input.accountId, 128),
        paymentMethod: input.paymentMethod,
        status: input.status,
        reminderDays: Math.max(0, Math.min(30, Math.round(input.reminderDays))),
        autoRemind: Boolean(input.autoRemind),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'users', uid, 'recurringBills', id), {
        ownerId: uid,
        title: sanitizeStr(input.title, 100),
        amount,
        category: sanitizeStr(input.category, 50),
        frequency: input.frequency,
        nextDueDate: input.nextDueDate,
        accountId: sanitizeStr(input.accountId, 128),
        paymentMethod: input.paymentMethod,
        status: input.status,
        lastPaidDate: '',
        reminderDays: Math.max(0, Math.min(30, Math.round(input.reminderDays))),
        autoRemind: Boolean(input.autoRemind),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function markRecurringBillPaid(
  uid: string,
  bill: RecurringBillRecord,
  accountId: string,
): Promise<void> {
  const today = getTodayIso();
  const path = `users/${uid}/recurringBills/${bill.id}`;
  try {
    await runTransaction(db, async (tx) => {
      const billRef = doc(db, 'users', uid, 'recurringBills', bill.id);
      const snap = await tx.get(billRef);
      if (!snap.exists()) {
        throw new Error('This recurring bill no longer exists.');
      }
      const stored = snap.data() as RecurringBillRecord;
      // Guard against rapid double-click duplicate payment logging
      if (stored.nextDueDate !== bill.nextDueDate) {
        throw new Error('This bill payment cycle has already been logged.');
      }

      const nextDue = advanceDueDate(stored.nextDueDate, stored.frequency);
      tx.update(billRef, {
        nextDueDate: nextDue,
        lastPaidDate: today,
        updatedAt: serverTimestamp(),
      });

      if (accountId) {
        const txnId = safeId('txn');
        tx.set(doc(db, 'users', uid, 'transactions', txnId), {
          ownerId: uid,
          type: 'expense',
          amount: stored.amount,
          category: stored.category,
          description: `${stored.title} (${stored.frequency} bill)`,
          merchant: stored.title,
          date: today,
          accountId,
          toAccountId: '',
          paymentMethod: stored.paymentMethod,
          notes: `Paid for due date ${stored.nextDueDate}`,
          source: 'recurring_bill',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        tx.update(doc(db, 'users', uid, 'accounts', accountId), {
          balance: increment(-stored.amount),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('already been logged') || error.message.includes('no longer exists'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteRecurringBill(uid: string, billId: string): Promise<void> {
  const path = `users/${uid}/recurringBills/${billId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'recurringBills', billId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveSavingsGoal(
  uid: string,
  input: {
    id?: string;
    name: string;
    targetAmount: number;
    currentAmount?: number;
    deadline: string;
    category: string;
    notes: string;
  },
): Promise<string> {
  const targetAmount = sanitizeAmount(input.targetAmount);
  if (targetAmount <= 0) throw new Error('Target amount must be greater than zero.');
  const id = input.id || safeId('goal');
  const path = `users/${uid}/savingsGoals/${id}`;
  try {
    if (input.id) {
      await updateDoc(doc(db, 'users', uid, 'savingsGoals', id), {
        name: sanitizeStr(input.name, 100),
        targetAmount,
        deadline: input.deadline,
        category: sanitizeStr(input.category, 50),
        notes: sanitizeStr(input.notes, 300),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'users', uid, 'savingsGoals', id), {
        ownerId: uid,
        name: sanitizeStr(input.name, 100),
        targetAmount,
        currentAmount: Math.max(0, sanitizeAmount(input.currentAmount ?? 0)),
        deadline: input.deadline,
        category: sanitizeStr(input.category, 50),
        notes: sanitizeStr(input.notes, 300),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function contributeToGoal(
  uid: string,
  goal: SavingsGoalRecord,
  amount: number,
  sourceAccountId?: string,
  paymentMethod: PaymentMethod = 'bank_transfer',
): Promise<void> {
  const cleanAmount = sanitizeAmount(amount);
  if (cleanAmount <= 0) throw new Error('Contribution must be greater than zero.');
  const path = `users/${uid}/savingsGoals/${goal.id}`;
  try {
    await runTransaction(db, async (tx) => {
      const goalRef = doc(db, 'users', uid, 'savingsGoals', goal.id);
      const snap = await tx.get(goalRef);
      if (!snap.exists()) throw new Error('This savings goal no longer exists.');
      const stored = snap.data() as SavingsGoalRecord;
      const nextAmount = roundMoney(stored.currentAmount + cleanAmount);

      tx.update(goalRef, {
        currentAmount: nextAmount,
        updatedAt: serverTimestamp(),
      });

      if (sourceAccountId) {
        const txnId = safeId('txn');
        tx.set(doc(db, 'users', uid, 'transactions', txnId), {
          ownerId: uid,
          type: 'expense',
          amount: cleanAmount,
          category: 'Savings Transfer',
          description: `Contribution to ${stored.name}`,
          merchant: stored.name,
          date: getTodayIso(),
          accountId: sourceAccountId,
          toAccountId: '',
          paymentMethod,
          notes: 'Logged from Savings Goals contribution',
          source: 'goal_contribution',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        tx.update(doc(db, 'users', uid, 'accounts', sourceAccountId), {
          balance: increment(-cleanAmount),
          updatedAt: serverTimestamp(),
        });
      }

      if (nextAmount >= stored.targetAmount && stored.currentAmount < stored.targetAmount) {
        const notifId = safeKeyId(`goal_done_${goal.id}`);
        tx.set(doc(db, 'users', uid, 'notifications', notifId), {
          ownerId: uid,
          type: 'goal_milestone',
          title: `Goal reached: ${stored.name}`,
          message: `You achieved 100% of your ${stored.name} savings target.`,
          severity: 'success',
          read: false,
          relatedId: goal.id,
          dedupeKey: `goal_done_${goal.id}`,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('no longer exists')) throw error;
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSavingsGoal(uid: string, goalId: string): Promise<void> {
  const path = `users/${uid}/savingsGoals/${goalId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'savingsGoals', goalId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createNotification(
  uid: string,
  input: {
    type: NotificationType;
    title: string;
    message: string;
    severity: NotificationSeverity;
    relatedId: string;
    dedupeKey: string;
  },
): Promise<boolean> {
  // Deterministic doc ID derived from dedupeKey prevents duplicate alert creation under concurrent refreshes
  const id = input.dedupeKey ? safeKeyId(`ntf_${input.dedupeKey}`) : safeId('ntf');
  const path = `users/${uid}/notifications/${id}`;
  try {
    return await runTransaction(db, async (tx) => {
      const ref = doc(db, 'users', uid, 'notifications', id);
      const snap = await tx.get(ref);
      if (snap.exists()) return false;
      tx.set(ref, {
        ownerId: uid,
        type: input.type,
        title: sanitizeStr(input.title, 120),
        message: sanitizeStr(input.message, 400),
        severity: input.severity,
        read: false,
        relatedId: sanitizeStr(input.relatedId, 128),
        dedupeKey: sanitizeStr(input.dedupeKey, 160),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return true;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function markNotificationRead(uid: string, notificationId: string, read = true): Promise<void> {
  const path = `users/${uid}/notifications/${notificationId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'notifications', notificationId), {
      read,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markAllNotificationsRead(uid: string, items: NotificationRecord[]): Promise<void> {
  const unread = items.filter((n) => !n.read);
  if (unread.length === 0) return;
  try {
    const batch = writeBatch(db);
    unread.slice(0, 400).forEach((item) => {
      batch.update(doc(db, 'users', uid, 'notifications', item.id), {
        read: true,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/notifications`);
  }
}

export async function deleteNotification(uid: string, notificationId: string): Promise<void> {
  const path = `users/${uid}/notifications/${notificationId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'notifications', notificationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveAiMessage(
  uid: string,
  role: 'user' | 'assistant',
  content: string,
): Promise<string> {
  const id = safeId('msg');
  const path = `users/${uid}/aiConversations/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'aiConversations', id), {
      ownerId: uid,
      role,
      content: sanitizeStr(content, 8000),
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function clearAiMessages(uid: string, messages: AiMessageRecord[]): Promise<void> {
  try {
    const batch = writeBatch(db);
    messages.slice(0, 400).forEach((m) => {
      batch.delete(doc(db, 'users', uid, 'aiConversations', m.id));
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}/aiConversations`);
  }
}

export async function saveConfirmedReceipt(
  uid: string,
  input: {
    merchant: string;
    date: string;
    totalAmount: number;
    currency: string;
    suggestedCategory: string;
    rawSummary: string;
    accountId: string;
    paymentMethod: PaymentMethod;
    notes: string;
  },
): Promise<{ receiptId: string; transactionId: string }> {
  const amount = sanitizeAmount(input.totalAmount);
  if (amount <= 0) throw new Error('Receipt amount must be greater than zero.');
  const cleanMerchant = sanitizeStr(input.merchant, 120);
  // Deterministic receipt ID prevents double-logging the exact same scanned receipt
  const receiptId = safeKeyId(`rcp_${input.date}_${Math.round(amount * 100)}_${cleanMerchant}`);
  const transactionId = safeId('txn');

  try {
    await runTransaction(db, async (tx) => {
      const receiptRef = doc(db, 'users', uid, 'receipts', receiptId);
      const existingReceipt = await tx.get(receiptRef);
      if (existingReceipt.exists()) {
        throw new Error(`A receipt from ${cleanMerchant} on ${input.date} for ${amount.toFixed(2)} has already been saved.`);
      }

      tx.set(doc(db, 'users', uid, 'transactions', transactionId), {
        ownerId: uid,
        type: 'expense',
        amount,
        category: sanitizeStr(input.suggestedCategory, 50),
        description: `Receipt: ${cleanMerchant}`,
        merchant: cleanMerchant,
        date: input.date,
        accountId: input.accountId,
        toAccountId: '',
        paymentMethod: input.paymentMethod,
        notes: sanitizeStr(input.notes || input.rawSummary, 500),
        source: 'receipt_ocr',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      tx.update(doc(db, 'users', uid, 'accounts', input.accountId), {
        balance: increment(-amount),
        updatedAt: serverTimestamp(),
      });
      tx.set(receiptRef, {
        ownerId: uid,
        merchant: cleanMerchant,
        date: input.date,
        totalAmount: amount,
        currency: sanitizeStr(input.currency, 10) || 'INR',
        suggestedCategory: sanitizeStr(input.suggestedCategory, 50),
        rawSummary: sanitizeStr(input.rawSummary, 500),
        transactionId,
        confirmed: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    return { receiptId, transactionId };
  } catch (error) {
    if (error instanceof Error && error.message.includes('already been saved')) throw error;
    handleFirestoreError(error, OperationType.CREATE, `users/${uid}/receipts/${receiptId}`);
  }
}

export async function clearAllUserFinancialData(uid: string): Promise<void> {
  const subcollections = [
    'transactions',
    'budgets',
    'recurringBills',
    'savingsGoals',
    'notifications',
    'aiConversations',
    'receipts',
    'accounts',
  ];

  for (const colName of subcollections) {
    const q = query(collection(db, 'users', uid, colName), where('ownerId', '==', uid), limit(250));
    const snap = await getDocs(q);
    if (snap.empty) continue;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }

  await updateDoc(doc(db, 'users', uid), {
    seededDemo: false,
    updatedAt: serverTimestamp(),
  });
}

// Explicit user-triggered sample workspace setup (capped and runs strictly on button click)
export async function seedSampleWorkspace(uid: string, currency: CurrencyCode): Promise<void> {
  const userSnap = await getDoc(doc(db, 'users', uid));
  if (userSnap.exists() && userSnap.data()?.seededDemo === true) {
    throw new Error('Sample workspace has already been loaded for this account.');
  }

  const month = getCurrentMonthKey();
  const prevMonth = shiftMonthKey(month, -1);
  const twoMonthsAgo = shiftMonthKey(month, -2);
  const today = getTodayIso();
  const inThreeDays = advanceDateByDays(today, 3);
  const inTenDays = advanceDateByDays(today, 10);
  const nextYear = advanceDateByDays(today, 220);

  const accBank = safeId('acc');
  const accUpi = safeId('acc');
  const accCard = safeId('acc');
  const accCash = safeId('acc');

  const isInr = currency === 'INR';
  const mult = isInr ? 50 : 1;

  try {
    const batch = writeBatch(db);

    // 4 core accounts
    batch.set(doc(db, 'users', uid, 'accounts', accBank), {
      ownerId: uid,
      name: isInr ? 'HDFC Primary Checking' : 'Meridian Checking',
      type: 'bank',
      institution: isInr ? 'HDFC Bank' : 'Meridian Bank',
      balance: 14250 * mult,
      creditLimit: 0,
      lastFour: '4821',
      currency,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', uid, 'accounts', accUpi), {
      ownerId: uid,
      name: isInr ? 'Google Pay UPI' : 'Instant Pay Wallet',
      type: 'upi',
      institution: isInr ? 'UPI Handle' : 'QuickPay',
      balance: 1680 * mult,
      creditLimit: 0,
      lastFour: '0192',
      currency,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', uid, 'accounts', accCard), {
      ownerId: uid,
      name: 'Sapphire Credit Card',
      type: 'credit_card',
      institution: isInr ? 'ICICI' : 'Chase',
      balance: -940 * mult,
      creditLimit: 12000 * mult,
      lastFour: '9042',
      currency,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', uid, 'accounts', accCash), {
      ownerId: uid,
      name: 'Cash Wallet',
      type: 'cash',
      institution: 'On hand',
      balance: 340 * mult,
      creditLimit: 0,
      lastFour: '',
      currency,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Core sample transactions across 3 months
    const sampleTxns: Array<{
      type: TransactionType;
      amount: number;
      category: string;
      description: string;
      merchant: string;
      date: string;
      accountId: string;
      paymentMethod: PaymentMethod;
    }> = [
      {
        type: 'income',
        amount: 6400 * mult,
        category: 'Salary',
        description: 'Monthly payroll deposit',
        merchant: 'Northstar Systems',
        date: `${month}-01`,
        accountId: accBank,
        paymentMethod: 'bank_transfer',
      },
      {
        type: 'expense',
        amount: 1650 * mult,
        category: 'Housing & Rent',
        description: 'Apartment monthly lease',
        merchant: 'Oakridge Residences',
        date: `${month}-03`,
        accountId: accBank,
        paymentMethod: 'bank_transfer',
      },
      {
        type: 'expense',
        amount: 420 * mult,
        category: 'Groceries',
        description: 'Weekly market & pantry restock',
        merchant: 'FreshHarvest Market',
        date: `${month}-06`,
        accountId: accUpi,
        paymentMethod: 'upi',
      },
      {
        type: 'expense',
        amount: 185 * mult,
        category: 'Food & Dining',
        description: 'Weekend dinner & coffee',
        merchant: 'Bistro Verde',
        date: `${month}-09`,
        accountId: accCard,
        paymentMethod: 'credit_card',
      },
      {
        type: 'expense',
        amount: 145 * mult,
        category: 'Utilities',
        description: 'Electricity & fiber internet',
        merchant: 'CityGrid Energy',
        date: `${month}-11`,
        accountId: accBank,
        paymentMethod: 'bank_transfer',
      },
      {
        type: 'income',
        amount: 950 * mult,
        category: 'Freelance',
        description: 'Product design consultation',
        merchant: 'Helix Labs',
        date: `${month}-12`,
        accountId: accBank,
        paymentMethod: 'bank_transfer',
      },
      {
        type: 'expense',
        amount: 210 * mult,
        category: 'Transportation',
        description: 'Commute pass & fuel refill',
        merchant: 'Metro Transit',
        date: `${month}-14`,
        accountId: accCash,
        paymentMethod: 'cash',
      },
      {
        type: 'income',
        amount: 6400 * mult,
        category: 'Salary',
        description: 'Prior month salary',
        merchant: 'Northstar Systems',
        date: `${prevMonth}-01`,
        accountId: accBank,
        paymentMethod: 'bank_transfer',
      },
      {
        type: 'expense',
        amount: 2780 * mult,
        category: 'Housing & Rent',
        description: 'Rent & monthly household bills',
        merchant: 'Oakridge Residences',
        date: `${prevMonth}-05`,
        accountId: accBank,
        paymentMethod: 'bank_transfer',
      },
      {
        type: 'income',
        amount: 6150 * mult,
        category: 'Salary',
        description: 'Payroll deposit',
        merchant: 'Northstar Systems',
        date: `${twoMonthsAgo}-01`,
        accountId: accBank,
        paymentMethod: 'bank_transfer',
      },
      {
        type: 'expense',
        amount: 3120 * mult,
        category: 'Housing & Rent',
        description: 'Rent & living expenses',
        merchant: 'Oakridge Residences',
        date: `${twoMonthsAgo}-05`,
        accountId: accBank,
        paymentMethod: 'bank_transfer',
      },
    ];

    sampleTxns.forEach((t) => {
      batch.set(doc(db, 'users', uid, 'transactions', safeId('txn')), {
        ownerId: uid,
        type: t.type,
        amount: t.amount,
        category: t.category,
        description: t.description,
        merchant: t.merchant,
        date: t.date,
        accountId: t.accountId,
        toAccountId: '',
        paymentMethod: t.paymentMethod,
        notes: '',
        source: 'manual',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    // Budgets
    const sampleBudgets = [
      { category: 'Housing & Rent', limitAmount: 1800 * mult, alertThreshold: 90 },
      { category: 'Groceries', limitAmount: 550 * mult, alertThreshold: 80 },
      { category: 'Food & Dining', limitAmount: 300 * mult, alertThreshold: 80 },
      { category: 'Utilities', limitAmount: 220 * mult, alertThreshold: 80 },
      { category: 'Transportation', limitAmount: 280 * mult, alertThreshold: 80 },
    ];
    sampleBudgets.forEach((b) => {
      batch.set(doc(db, 'users', uid, 'budgets', safeId('bgt')), {
        ownerId: uid,
        category: b.category,
        month,
        limitAmount: b.limitAmount,
        alertThreshold: b.alertThreshold,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    // Recurring bills
    const sampleBills = [
      {
        title: 'Fiber Broadband & Mobile',
        amount: 89 * mult,
        category: 'Utilities',
        frequency: 'monthly' as BillFrequency,
        nextDueDate: inThreeDays,
        accountId: accBank,
        paymentMethod: 'bank_transfer' as PaymentMethod,
      },
      {
        title: 'Cloud Storage & Streaming',
        amount: 29 * mult,
        category: 'Subscriptions',
        frequency: 'monthly' as BillFrequency,
        nextDueDate: inTenDays,
        accountId: accCard,
        paymentMethod: 'credit_card' as PaymentMethod,
      },
    ];
    sampleBills.forEach((bill) => {
      batch.set(doc(db, 'users', uid, 'recurringBills', safeId('bill')), {
        ownerId: uid,
        ...bill,
        status: 'active',
        lastPaidDate: '',
        reminderDays: 5,
        autoRemind: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    // Savings goals
    batch.set(doc(db, 'users', uid, 'savingsGoals', safeId('goal')), {
      ownerId: uid,
      name: 'Emergency Reserve (6 Months)',
      targetAmount: 18000 * mult,
      currentAmount: 10400 * mult,
      deadline: nextYear,
      category: 'Emergency Fund',
      notes: 'High-yield liquid cushion for unexpected expenses.',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', uid, 'savingsGoals', safeId('goal')), {
      ownerId: uid,
      name: 'Annual Travel Fund',
      targetAmount: 4500 * mult,
      currentAmount: 2150 * mult,
      deadline: nextYear,
      category: 'Travel',
      notes: 'Flights, lodging, and excursions.',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'users', uid), {
      seededDemo: true,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/seed`);
  }
}

function advanceDateByDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export async function fetchUserReceipts(uid: string): Promise<ReceiptRecord[]> {
  try {
    const q = query(
      collection(db, 'users', uid, 'receipts'),
      where('ownerId', '==', uid),
      orderBy('date', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReceiptRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/receipts`);
  }
}

export type {
  FinancialAccount,
  TransactionRecord,
  BudgetRecord,
  RecurringBillRecord,
  SavingsGoalRecord,
  NotificationRecord,
  AiMessageRecord,
  ReceiptRecord,
};
