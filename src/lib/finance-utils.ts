import type {
  AccountType,
  BillFrequency,
  CurrencyCode,
  PaymentMethod,
} from '../types/finance';

export const CURRENCIES: Array<{ code: CurrencyCode; label: string; symbol: string }> = [
  { code: 'INR', label: 'Indian Rupee (INR)', symbol: '₹' },
  { code: 'USD', label: 'US Dollar (USD)', symbol: '$' },
  { code: 'EUR', label: 'Euro (EUR)', symbol: '€' },
  { code: 'GBP', label: 'British Pound (GBP)', symbol: '£' },
  { code: 'CAD', label: 'Canadian Dollar (CAD)', symbol: 'CA$' },
  { code: 'AUD', label: 'Australian Dollar (AUD)', symbol: 'A$' },
  { code: 'SGD', label: 'Singapore Dollar (SGD)', symbol: 'S$' },
  { code: 'JPY', label: 'Japanese Yen (JPY)', symbol: '¥' },
];

export const EXPENSE_CATEGORIES = [
  'Housing & Rent',
  'Food & Dining',
  'Groceries',
  'Utilities',
  'Transportation',
  'Healthcare',
  'Shopping',
  'Entertainment',
  'Subscriptions',
  'Travel',
  'Education',
  'Insurance',
  'Savings Transfer',
  'Other Expense',
];

export const INCOME_CATEGORIES = [
  'Salary',
  'Freelance',
  'Investments',
  'Rental Income',
  'Bonus',
  'Refund',
  'Other Income',
];

export const GOAL_CATEGORIES = [
  'Emergency Fund',
  'Home Down Payment',
  'Travel',
  'Retirement',
  'Education',
  'Vehicle',
  'Investments',
  'Tech & Gear',
  'Other',
];

export const PAYMENT_METHODS: Array<{ value: PaymentMethod; label: string }> = [
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'upi', label: 'UPI' },
  { value: 'credit_card', label: 'Credit Card' },
  { value: 'debit_card', label: 'Debit Card' },
  { value: 'cash', label: 'Cash' },
  { value: 'other', label: 'Other' },
];

export const ACCOUNT_TYPES: Array<{ value: AccountType; label: string }> = [
  { value: 'bank', label: 'Bank Account' },
  { value: 'upi', label: 'UPI Account' },
  { value: 'credit_card', label: 'Credit Card' },
  { value: 'cash', label: 'Cash Wallet' },
];

export const BILL_FREQUENCIES: Array<{ value: BillFrequency; label: string }> = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'yearly', label: 'Yearly' },
];

export const CATEGORY_COLORS: Record<string, string> = {
  'Housing & Rent': '#10B981',
  'Food & Dining': '#38BDF8',
  Groceries: '#34D399',
  Utilities: '#F59E0B',
  Transportation: '#818CF8',
  Healthcare: '#FB7185',
  Shopping: '#F472B6',
  Entertainment: '#A78BFA',
  Subscriptions: '#2DD4BF',
  Travel: '#60A5FA',
  Education: '#FBBF24',
  Insurance: '#94A3B8',
  'Savings Transfer': '#059669',
  'Other Expense': '#64748B',
};

export function getCurrencyLocale(code: CurrencyCode): string {
  switch (code) {
    case 'INR':
      return 'en-IN';
    case 'GBP':
      return 'en-GB';
    case 'EUR':
      return 'de-DE';
    case 'JPY':
      return 'ja-JP';
    default:
      return 'en-US';
  }
}

export function formatMoney(amount: number, currency: CurrencyCode = 'INR', compact = false): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  try {
    return new Intl.NumberFormat(getCurrencyLocale(currency), {
      style: 'currency',
      currency,
      maximumFractionDigits: currency === 'JPY' ? 0 : compact && Math.abs(safe) >= 1000 ? 0 : 2,
      minimumFractionDigits: currency === 'JPY' || (compact && Math.abs(safe) >= 1000) ? 0 : 2,
      notation: compact && Math.abs(safe) >= 100000 ? 'compact' : 'standard',
    }).format(safe);
  } catch {
    return `${currency} ${safe.toFixed(2)}`;
  }
}

export function roundMoney(value: number): number {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function getTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getCurrentMonthKey(): string {
  return getTodayIso().slice(0, 7);
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m - 1 + deltaMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', {
    month: 'short',
    year: 'numeric',
  });
}

export function formatShortDate(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function daysUntilDate(isoDate: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return 0;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const [y, m, d] = isoDate.split('-').map(Number);
  const target = new Date(y, m - 1, d);
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function addMonthsClamped(year: number, monthIndex0: number, day: number, deltaMonths: number): Date {
  const totalMonths = year * 12 + monthIndex0 + deltaMonths;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth0 = ((totalMonths % 12) + 12) % 12;
  const lastDayOfTargetMonth = new Date(targetYear, targetMonth0 + 1, 0).getDate();
  return new Date(targetYear, targetMonth0, Math.min(day, lastDayOfTargetMonth));
}

export function advanceDueDate(isoDate: string, frequency: BillFrequency): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  let dt: Date;
  switch (frequency) {
    case 'weekly':
      dt = new Date(y, m - 1, d);
      dt.setDate(dt.getDate() + 7);
      break;
    case 'monthly':
      dt = addMonthsClamped(y, m - 1, d, 1);
      break;
    case 'quarterly':
      dt = addMonthsClamped(y, m - 1, d, 3);
      break;
    case 'yearly':
      dt = addMonthsClamped(y, m - 1, d, 12);
      break;
  }
  const ny = dt.getFullYear();
  const nm = String(dt.getMonth() + 1).padStart(2, '0');
  const nd = String(dt.getDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

export function safeId(prefix = 'id'): string {
  const random = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${random}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function safeKeyId(raw: string, maxLen = 120): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, maxLen) || safeId('key');
}

export function paymentMethodLabel(method: PaymentMethod): string {
  return PAYMENT_METHODS.find((m) => m.value === method)?.label ?? method;
}

export function accountTypeLabel(type: AccountType): string {
  return ACCOUNT_TYPES.find((t) => t.value === type)?.label ?? type;
}

export function getMonthListEndingAt(endMonth: string, count: number): string[] {
  const result: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    result.push(shiftMonthKey(endMonth, -i));
  }
  return result;
}
