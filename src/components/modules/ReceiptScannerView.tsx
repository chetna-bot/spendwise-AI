import React, { useEffect, useRef, useState } from 'react';
import { Upload, ScanLine, CheckCircle2, FileText } from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import {
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  formatMoney,
  formatShortDate,
  getTodayIso,
} from '../../lib/finance-utils';
import type {
  CurrencyCode,
  FinancialAccount,
  PaymentMethod,
  ReceiptRecord,
} from '../../types/finance';

interface ReceiptScannerViewProps {
  currency: CurrencyCode;
  accounts: FinancialAccount[];
  receipts: ReceiptRecord[];
  onConfirmSave: (input: {
    merchant: string;
    date: string;
    totalAmount: number;
    currency: string;
    suggestedCategory: string;
    rawSummary: string;
    accountId: string;
    paymentMethod: PaymentMethod;
    notes: string;
  }) => Promise<void>;
}

interface ExtractedDraft {
  merchant: string;
  date: string;
  totalAmount: string;
  currency: string;
  suggestedCategory: string;
  summary: string;
  lineItems: Array<{ name: string; amount: number }>;
}

const MAX_IMAGE_INPUT_BYTES = 6.5 * 1024 * 1024;
const MAX_PDF_INPUT_BYTES = 3 * 1024 * 1024;
const IMAGE_COMPRESS_THRESHOLD_BYTES = 2.2 * 1024 * 1024;
const MAX_BASE64_CHARS = 3_900_000;

function readFileAsBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

async function prepareReceiptPayload(
  file: File,
): Promise<{ base64: string; mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf' }> {
  const mime = file.type as 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
  if (mime === 'application/pdf' || file.size <= IMAGE_COMPRESS_THRESHOLD_BYTES) {
    return { base64: await readFileAsBase64(file), mimeType: mime };
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not process receipt image.'));
      el.src = bitmapUrl;
    });

    const maxDim = 2048;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { base64: await readFileAsBase64(file), mimeType: mime };
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    for (const quality of [0.85, 0.72, 0.58]) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      const commaIdx = dataUrl.indexOf(',');
      const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
      if (base64.length <= MAX_BASE64_CHARS) {
        return { base64, mimeType: 'image/jpeg' };
      }
    }
    throw new Error('Image is still too large after optimization. Please upload a smaller or cropped receipt.');
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export function ReceiptScannerView({
  currency,
  accounts,
  receipts,
  onConfirmSave,
}: ReceiptScannerViewProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [draft, setDraft] = useState<ExtractedDraft | null>(null);
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('credit_card');

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setSuccessMsg('');
    setDraft(null);

    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    if (!allowed.includes(file.type)) {
      setError('Upload a JPG, PNG, WebP image, or PDF receipt.');
      return;
    }
    if (file.type === 'application/pdf' && file.size > MAX_PDF_INPUT_BYTES) {
      setError('PDF is too large. Keep PDF receipts under 3 MB (or upload a photo/screenshot).');
      return;
    }
    if (file.size > MAX_IMAGE_INPUT_BYTES) {
      setError('File is too large. Keep receipt images under 6.5 MB.');
      return;
    }

    setFileName(file.name);
    if (file.type.startsWith('image/')) {
      setPreviewUrl(URL.createObjectURL(file));
    } else {
      setPreviewUrl(null);
    }

    setScanning(true);
    try {
      const { base64, mimeType } = await prepareReceiptPayload(file);

      const res = await authFetch('/api/ai/scan-receipt', {
        method: 'POST',
        body: JSON.stringify({
          imageBase64: base64,
          mimeType,
          defaultCurrency: currency,
          categories: EXPENSE_CATEGORIES,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Receipt extraction failed.');
      }

      setDraft({
        merchant: data.merchant || 'Unknown Merchant',
        date: data.date || getTodayIso(),
        totalAmount: String(data.totalAmount ?? 0),
        currency: data.currency || currency,
        suggestedCategory: EXPENSE_CATEGORIES.includes(data.suggestedCategory)
          ? data.suggestedCategory
          : 'Other Expense',
        summary: data.summary || '',
        lineItems: Array.isArray(data.lineItems) ? data.lineItems : [],
      });
      if (!accountId && accounts[0]?.id) {
        setAccountId(accounts[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to scan receipt.');
    } finally {
      setScanning(false);
    }
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setError('');
    const numAmt = Number(draft.totalAmount);
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      setError('Enter a valid total amount greater than zero.');
      return;
    }
    const targetAccount = accountId || accounts[0]?.id || '';
    if (!targetAccount) {
      setError('Create an account in the Accounts tab before saving this receipt.');
      return;
    }

    setSaving(true);
    try {
      await onConfirmSave({
        merchant: draft.merchant.trim(),
        date: draft.date,
        totalAmount: numAmt,
        currency: draft.currency,
        suggestedCategory: draft.suggestedCategory,
        rawSummary: draft.summary.trim(),
        accountId: targetAccount,
        paymentMethod,
        notes: draft.summary.trim(),
      });
      setSuccessMsg(`Saved ${draft.merchant} (${formatMoney(numAmt, currency)}) to your transaction ledger.`);
      setDraft(null);
      setPreviewUrl(null);
      setFileName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save confirmed receipt.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-white">Receipt scanner</h2>
        <p className="text-sm text-slate-400 mt-1">
          Upload a receipt image or PDF to extract merchant, date, total amount, and category before confirming.
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Upload column */}
        <div className="lg:col-span-5 bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-6 space-y-4">
          <div
            onClick={() => fileRef.current?.click()}
            className="border-2 border-dashed border-slate-700 hover:border-emerald-500/60 rounded-xl p-8 text-center cursor-pointer transition-colors bg-[#08101C]/60"
          >
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              className="hidden"
              onChange={(e) => handleFileChange(e.target.files?.[0])}
            />
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="Uploaded receipt preview"
                className="max-h-60 mx-auto rounded-lg object-contain"
              />
            ) : (
              <>
                <Upload className="w-8 h-8 text-emerald-400 mx-auto mb-3" />
                <div className="text-sm font-medium text-white">Click to upload receipt</div>
                <p className="text-xs text-slate-400 mt-1">JPG, PNG, WebP (up to 6.5 MB) or PDF (up to 3 MB)</p>
              </>
            )}
          </div>

          {fileName && (
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <FileText className="w-4 h-4 shrink-0 text-emerald-400" />
              <span className="truncate">{fileName}</span>
            </div>
          )}

          {scanning && (
            <div className="flex items-center gap-2.5 text-sm text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-lg px-4 py-3">
              <ScanLine className="w-4 h-4 shrink-0" />
              <span>Extracting merchant, date, and amount via OCR...</span>
            </div>
          )}

          {error && (
            <div role="alert" className="px-4 py-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
              {error}
            </div>
          )}

          {successMsg && (
            <div className="flex items-start gap-2.5 px-4 py-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}
        </div>

        {/* Review & Confirm column */}
        <div className="lg:col-span-7 bg-[#0E1A2B] border border-slate-800/90 rounded-xl p-6">
          <h3 className="text-base font-semibold text-white mb-1">Confirm extracted details</h3>
          <p className="text-xs text-slate-400 mb-5">
            Nothing is saved to your ledger until you review and confirm below.
          </p>

          {!draft ? (
            <div className="py-16 text-center text-sm text-slate-500">
              Upload a receipt on the left to inspect extracted merchant, date, amount, and suggested category.
            </div>
          ) : (
            <form onSubmit={handleConfirm} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1.5">Merchant</label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={draft.merchant}
                    onChange={(e) => setDraft({ ...draft, merchant: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1.5">Date</label>
                  <input
                    type="date"
                    required
                    value={draft.date}
                    onChange={(e) => setDraft({ ...draft, date: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1.5">
                    Total amount ({draft.currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={draft.totalAmount}
                    onChange={(e) => setDraft({ ...draft, totalAmount: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white font-mono tabular-nums text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1.5">Suggested category</label>
                  <select
                    value={draft.suggestedCategory}
                    onChange={(e) => setDraft({ ...draft, suggestedCategory: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white text-sm focus:border-emerald-500 focus:outline-none"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1.5">Charge account</label>
                  <select
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    required
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white text-sm focus:border-emerald-500 focus:outline-none"
                  >
                    {accounts.length === 0 && <option value="">No accounts yet</option>}
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1.5">Payment method</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101C] border border-slate-800 text-white text-sm focus:border-emerald-500 focus:outline-none"
                  >
                    {PAYMENT_METHODS.map((pm) => (
                      <option key={pm.value} value={pm.value}>
                        {pm.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {draft.lineItems.length > 0 && (
                <div className="pt-2">
                  <div className="text-xs font-medium text-slate-400 mb-2">Extracted line items</div>
                  <div className="bg-[#08101C] border border-slate-800 rounded-lg divide-y divide-slate-800/70 max-h-36 overflow-y-auto">
                    {draft.lineItems.map((item, idx) => (
                      <div key={idx} className="flex items-center justify-between px-3 py-2 text-xs">
                        <span className="text-slate-300 truncate pr-2">{item.name}</span>
                        <span className="font-mono tabular-nums text-slate-200 shrink-0">
                          {formatMoney(item.amount, currency)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">Notes / Summary</label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={draft.summary}
                  onChange={(e) => setDraft({ ...draft, summary: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-lg bg-[#08101C] border border-slate-800 text-white text-sm focus:border-emerald-500 focus:outline-none resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setDraft(null)}
                  className="px-4 py-2.5 rounded-lg text-sm font-medium text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
                >
                  Discard
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-[#04120C] text-sm font-semibold cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Confirm & Save Expense'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* History */}
      {receipts.length > 0 && (
        <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-800/80">
            <h3 className="text-base font-semibold text-white">Confirmed receipt history</h3>
          </div>
          <div className="divide-y divide-slate-800/70">
            {receipts.map((r) => (
              <div key={r.id} className="px-6 py-3.5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-white truncate">{r.merchant}</div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    {r.suggestedCategory} · {formatShortDate(r.date)}
                  </div>
                </div>
                <span className="font-mono tabular-nums text-sm font-medium text-slate-200 shrink-0">
                  {formatMoney(r.totalAmount, currency)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
