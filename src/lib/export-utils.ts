import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import writeXlsxFile, { type Row, type Sheet, type FileContent } from 'write-excel-file/browser';
import { formatMoney, formatMonthLabel, paymentMethodLabel } from './finance-utils';
import type {
  BudgetRecord,
  CurrencyCode,
  FinancialAccount,
  RecurringBillRecord,
  SavingsGoalRecord,
  TransactionRecord,
} from '../types/finance';

function csvSafeCell(value: unknown): string {
  const str = String(value ?? '');
  const escaped = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${escaped.replace(/"/g, '""')}"`;
}

function safeExcelText(value: unknown): string {
  const str = String(value ?? '');
  return /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface ExportPayload {
  userName: string;
  currency: CurrencyCode;
  periodLabel: string;
  transactions: TransactionRecord[];
  accounts: FinancialAccount[];
  budgets: BudgetRecord[];
  bills: RecurringBillRecord[];
  goals: SavingsGoalRecord[];
  summary: {
    income: number;
    expenses: number;
    savings: number;
    totalBalance: number;
  };
}

export function exportReportCsv(payload: ExportPayload): void {
  const accountMap = new Map(payload.accounts.map((a) => [a.id, a.name]));
  const headers = ['Date', 'Type', 'Category', 'Description', 'Merchant', 'Account', 'Payment Method', 'Amount', 'Currency', 'Notes'];
  const rows = payload.transactions.map((t) => [
    t.date,
    t.type,
    t.category,
    t.description,
    t.merchant,
    accountMap.get(t.accountId) ?? t.accountId,
    paymentMethodLabel(t.paymentMethod),
    t.type === 'expense' ? -t.amount : t.amount,
    payload.currency,
    t.notes,
  ]);

  const lines = [
    [csvSafeCell('SpendWise AI Financial Report'), csvSafeCell(payload.periodLabel), csvSafeCell(payload.userName)].join(','),
    [csvSafeCell('Total Income'), csvSafeCell(payload.summary.income), csvSafeCell('Total Expenses'), csvSafeCell(payload.summary.expenses), csvSafeCell('Net Savings'), csvSafeCell(payload.summary.savings), csvSafeCell('Total Balance'), csvSafeCell(payload.summary.totalBalance)].join(','),
    '',
    headers.map(csvSafeCell).join(','),
    ...rows.map((r) => r.map(csvSafeCell).join(',')),
  ];

  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, `spendwise-report-${payload.periodLabel.toLowerCase().replace(/\s+/g, '-')}.csv`);
}

function headerRow(labels: string[]): Row {
  return labels.map((label) => ({ value: label, fontWeight: 'bold' as const }));
}

export async function exportReportExcel(payload: ExportPayload): Promise<void> {
  const accountMap = new Map(payload.accounts.map((a) => [a.id, a.name]));

  const summaryData: Row[] = [
    headerRow(['Metric', 'Value']),
    ['Report Period', safeExcelText(payload.periodLabel)],
    ['Account Holder', safeExcelText(payload.userName)],
    ['Currency', payload.currency],
    ['Total Income', payload.summary.income],
    ['Total Expenses', payload.summary.expenses],
    ['Net Savings', payload.summary.savings],
    ['Available Balance', payload.summary.totalBalance],
  ];

  const txData: Row[] = [
    headerRow(['Date', 'Type', 'Category', 'Description', 'Merchant', 'Account', 'Payment Method', 'Amount', 'Source', 'Notes']),
    ...(payload.transactions.length
      ? payload.transactions.map((t): Row => [
          t.date,
          t.type,
          safeExcelText(t.category),
          safeExcelText(t.description),
          safeExcelText(t.merchant),
          safeExcelText(accountMap.get(t.accountId) ?? t.accountId),
          paymentMethodLabel(t.paymentMethod),
          t.amount,
          t.source,
          safeExcelText(t.notes),
        ])
      : [['-', '-', 'No transactions', '', '', '', '', 0, '', '']]),
  ];

  const accountData: Row[] = [
    headerRow(['Account', 'Type', 'Institution', 'Balance', 'Credit Limit', 'Currency']),
    ...(payload.accounts.length
      ? payload.accounts.map((a): Row => [
          safeExcelText(a.name),
          a.type,
          safeExcelText(a.institution),
          a.balance,
          a.creditLimit,
          a.currency,
        ])
      : [['No accounts', '', '', 0, 0, payload.currency]]),
  ];

  const budgetData: Row[] = [
    headerRow(['Month', 'Category', 'Limit', 'Alert Threshold (%)']),
    ...(payload.budgets.length
      ? payload.budgets.map((b): Row => [
          formatMonthLabel(b.month),
          safeExcelText(b.category),
          b.limitAmount,
          b.alertThreshold,
        ])
      : [['-', 'No budgets', 0, 0]]),
  ];

  const billData: Row[] = [
    headerRow(['Title', 'Amount', 'Frequency', 'Next Due Date', 'Category', 'Status']),
    ...(payload.bills.length
      ? payload.bills.map((b): Row => [
          safeExcelText(b.title),
          b.amount,
          b.frequency,
          b.nextDueDate,
          safeExcelText(b.category),
          b.status,
        ])
      : [['No recurring bills', 0, '', '', '', '']]),
  ];

  const goalData: Row[] = [
    headerRow(['Goal', 'Category', 'Saved', 'Target', 'Progress (%)', 'Deadline']),
    ...(payload.goals.length
      ? payload.goals.map((g): Row => [
          safeExcelText(g.name),
          safeExcelText(g.category),
          g.currentAmount,
          g.targetAmount,
          g.targetAmount > 0 ? Number(((g.currentAmount / g.targetAmount) * 100).toFixed(1)) : 0,
          g.deadline,
        ])
      : [['No savings goals', '', 0, 0, 0, '']]),
  ];

  const sheets: Sheet<FileContent>[] = [
    { sheet: 'Summary', data: summaryData },
    { sheet: 'Transactions', data: txData },
    { sheet: 'Accounts', data: accountData },
    { sheet: 'Budgets', data: budgetData },
    { sheet: 'Recurring Bills', data: billData },
    { sheet: 'Savings Goals', data: goalData },
  ];

  const safeSlug = payload.periodLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const blob = await writeXlsxFile(sheets).toBlob();
  downloadBlob(blob, `spendwise-report-${safeSlug}.xlsx`);
}

function formatPdfMoney(amount: number, currency: CurrencyCode): string {
  const formatted = formatMoney(amount, currency);
  return currency === 'INR' ? formatted.replace(/₹/g, 'Rs. ') : formatted;
}

export function exportReportPdf(payload: ExportPayload): void {
  const accountMap = new Map(payload.accounts.map((a) => [a.id, a.name]));
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });

  // Header band
  doc.setFillColor(8, 16, 28);
  doc.rect(0, 0, 595, 86, 'F');
  doc.setTextColor(16, 185, 129);
  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.text('SpendWise AI', 40, 38);
  doc.setTextColor(226, 232, 240);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'normal');
  doc.text(`Personal Financial Statement · ${payload.periodLabel}`, 40, 58);
  doc.setTextColor(148, 163, 184);
  doc.setFontSize(9);
  doc.text(`Prepared for ${payload.userName} · Generated ${new Date().toLocaleDateString('en-IN')}`, 40, 73);

  // Summary KPIs
  const cards = [
    { label: 'Total Income', value: formatPdfMoney(payload.summary.income, payload.currency) },
    { label: 'Total Expenses', value: formatPdfMoney(payload.summary.expenses, payload.currency) },
    { label: 'Net Savings', value: formatPdfMoney(payload.summary.savings, payload.currency) },
    { label: 'Available Balance', value: formatPdfMoney(payload.summary.totalBalance, payload.currency) },
  ];
  cards.forEach((c, idx) => {
    const x = 40 + idx * 132;
    doc.setFillColor(241, 245, 249);
    doc.roundedRect(x, 108, 120, 52, 6, 6, 'F');
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(8);
    doc.text(c.label, x + 10, 126);
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text(c.value, x + 10, 146);
    doc.setFont('helvetica', 'normal');
  });

  // Transactions Table
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text('Transaction Ledger', 40, 188);

  autoTable(doc, {
    startY: 198,
    head: [['Date', 'Description', 'Category', 'Account', 'Type', 'Amount']],
    body: payload.transactions.slice(0, 150).map((t) => [
      t.date,
      t.description.slice(0, 34),
      t.category,
      (accountMap.get(t.accountId) ?? '-').slice(0, 20),
      t.type,
      formatPdfMoney(t.amount, payload.currency),
    ]),
    styles: { fontSize: 8, cellPadding: 5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [14, 26, 43], textColor: [241, 245, 249] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: { 5: { halign: 'right' } },
    margin: { left: 40, right: 40 },
  });

  // Accounts Summary Table
  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 260;
  if (payload.accounts.length > 0 && finalY < 680) {
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text('Account Balances', 40, finalY + 28);
    autoTable(doc, {
      startY: finalY + 38,
      head: [['Account Name', 'Type', 'Institution', 'Balance']],
      body: payload.accounts.map((a) => [a.name, a.type.replace('_', ' '), a.institution || '-', formatPdfMoney(a.balance, payload.currency)]),
      styles: { fontSize: 8.5, cellPadding: 5 },
      headStyles: { fillColor: [16, 185, 129], textColor: [255, 255, 255] },
      columnStyles: { 3: { halign: 'right' } },
      margin: { left: 40, right: 40 },
    });
  }

  doc.save(`spendwise-report-${payload.periodLabel.toLowerCase().replace(/\s+/g, '-')}.pdf`);
}
