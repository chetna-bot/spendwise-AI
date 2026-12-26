import type { Timestamp } from 'firebase/firestore';

export type CurrencyCode = 'USD' | 'INR' | 'EUR' | 'GBP' | 'JPY' | 'CAD' | 'AUD' | 'SGD';

export type AccountType = 'cash' | 'bank' | 'upi' | 'credit_card';

export type TransactionType = 'income' | 'expense' | 'transfer';

export type PaymentMethod = 'cash' | 'bank_transfer' | 'upi' | 'credit_card' | 'debit_card' | 'other';

export type TransactionSource = 'manual' | 'receipt_ocr' | 'recurring_bill' | 'goal_contribution' | 'transfer';

export type BillFrequency = 'weekly' | 'monthly' | 'quarterly' | 'yearly';

export type BillStatus = 'active' | 'paused';

export type NotificationType =
  | 'bill_reminder'
  | 'budget_alert'
  | 'overdue_payment'
  | 'monthly_summary'
  | 'goal_milestone';

export type NotificationSeverity = 'info' | 'warning' | 'critical' | 'success';

export interface NotificationPrefs {
  billReminders: boolean;
  budgetAlerts: boolean;
  overdueAlerts: boolean;
  monthlySummary: boolean;
  reminderDaysBefore: number;
}

export interface UserProfile {
  ownerId: string;
  email: string;
  displayName: string;
  currency: CurrencyCode;
  monthlyIncomeTarget: number;
  notifications: NotificationPrefs;
  seededDemo: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface FinancialAccount {
  id: string;
  ownerId: string;
  name: string;
  type: AccountType;
  institution: string;
  balance: number;
  creditLimit: number;
  lastFour: string;
  currency: CurrencyCode;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface TransactionRecord {
  id: string;
  ownerId: string;
  type: TransactionType;
  amount: number;
  category: string;
  description: string;
  merchant: string;
  date: string; // YYYY-MM-DD
  accountId: string;
  toAccountId: string;
  paymentMethod: PaymentMethod;
  notes: string;
  source: TransactionSource;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BudgetRecord {
  id: string;
  ownerId: string;
  category: string;
  month: string; // YYYY-MM
  limitAmount: number;
  alertThreshold: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface RecurringBillRecord {
  id: string;
  ownerId: string;
  title: string;
  amount: number;
  category: string;
  frequency: BillFrequency;
  nextDueDate: string; // YYYY-MM-DD
  accountId: string;
  paymentMethod: PaymentMethod;
  status: BillStatus;
  lastPaidDate: string;
  reminderDays: number;
  autoRemind: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SavingsGoalRecord {
  id: string;
  ownerId: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  deadline: string; // YYYY-MM-DD
  category: string;
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface NotificationRecord {
  id: string;
  ownerId: string;
  type: NotificationType;
  title: string;
  message: string;
  severity: NotificationSeverity;
  read: boolean;
  relatedId: string;
  dedupeKey: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AiMessageRecord {
  id: string;
  ownerId: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt?: Timestamp;
}

export interface ReceiptRecord {
  id: string;
  ownerId: string;
  merchant: string;
  date: string;
  totalAmount: number;
  currency: string;
  suggestedCategory: string;
  rawSummary: string;
  transactionId: string;
  confirmed: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type ModuleKey =
  | 'dashboard'
  | 'transactions'
  | 'budgets'
  | 'bills'
  | 'accounts'
  | 'goals'
  | 'analytics'
  | 'assistant'
  | 'receipts'
  | 'notifications'
  | 'reports'
  | 'settings';
