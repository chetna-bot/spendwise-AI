import fs from 'fs';
import path from 'path';
import type { IncomingMessage } from 'http';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface ApiResult {
  status: number;
  body: Record<string, unknown>;
}

function resolveFirebaseProjectId(): string {
  const fromEnv = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID;
  if (fromEnv) return fromEnv.trim();

  const candidatePaths = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(__dirname, '..', 'firebase-applet-config.json'),
  ];

  for (const configPath of candidatePaths) {
    try {
      if (fs.existsSync(configPath)) {
        const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
        if (parsed.projectId) return parsed.projectId;
      }
    } catch {
      // Try next candidate path
    }
  }

  throw new Error('Firebase project ID is missing. Include firebase-applet-config.json or set FIREBASE_PROJECT_ID.');
}

function getAdminAuth() {
  const adminApp = getApps().length
    ? getApp()
    : initializeApp({
        projectId: resolveFirebaseProjectId(),
      });
  return getAuth(adminApp);
}

function getGenAI(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export function setApiSecurityHeaders(res: { setHeader(name: string, value: string): unknown }): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cache-Control', 'no-store');
}

export async function parseNodeRequestBody(
  req: IncomingMessage & { body?: unknown },
  maxBytes: number,
): Promise<{ ok: true; body: unknown } | { ok: false; result: ApiResult }> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body, 'utf8') > maxBytes) {
        return { ok: false, result: { status: 413, body: { error: 'Request payload is too large.' } } };
      }
      try {
        return { ok: true, body: JSON.parse(req.body) };
      } catch {
        return { ok: false, result: { status: 400, body: { error: 'Invalid JSON request body.' } } };
      }
    }
    return { ok: true, body: req.body };
  }

  const chunks: Buffer[] = [];
  let total = 0;
  try {
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > maxBytes) {
        return { ok: false, result: { status: 413, body: { error: 'Request payload is too large.' } } };
      }
      chunks.push(buf);
    }
    const raw = Buffer.concat(chunks).toString('utf8');
    if (!raw.trim()) {
      return { ok: true, body: {} };
    }
    return { ok: true, body: JSON.parse(raw) };
  } catch {
    return { ok: false, result: { status: 400, body: { error: 'Invalid JSON request body.' } } };
  }
}

export async function verifyBearerToken(
  authHeader: string | string[] | undefined,
): Promise<{ ok: true; uid: string } | { ok: false; result: ApiResult }> {
  const headerVal = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  if (!headerVal || !headerVal.startsWith('Bearer ')) {
    return {
      ok: false,
      result: { status: 401, body: { error: 'Authentication required. Please sign in.' } },
    };
  }

  const token = headerVal.slice('Bearer '.length).trim();
  if (!token) {
    return {
      ok: false,
      result: { status: 401, body: { error: 'Missing authentication token.' } },
    };
  }

  try {
    const decoded = await getAdminAuth().verifyIdToken(token);
    return { ok: true, uid: decoded.uid };
  } catch (err) {
    console.error('Token verification failed:', err);
    return {
      ok: false,
      result: { status: 401, body: { error: 'Invalid or expired session. Please sign in again.' } },
    };
  }
}

const rateBuckets = new Map<string, number[]>();

function isRateLimited(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const prev = rateBuckets.get(key) ?? [];
  const active = prev.filter((ts) => now - ts < windowMs);
  if (active.length >= maxRequests) {
    rateBuckets.set(key, active);
    return true;
  }
  active.push(now);
  rateBuckets.set(key, active);
  return false;
}

const STRICT_BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

function verifyFileMagicBytes(
  base64: string,
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf',
): { ok: true } | { ok: false; reason: string } {
  const normalized = base64.replace(/\s+/g, '');
  if (!normalized || normalized.length % 4 !== 0 || !STRICT_BASE64_RE.test(normalized)) {
    return { ok: false, reason: 'Invalid encoded file data.' };
  }

  const buffer = Buffer.from(normalized, 'base64');
  const maxBytes = 6.5 * 1024 * 1024;
  if (buffer.length < 12 || buffer.length > maxBytes) {
    return { ok: false, reason: 'Receipt file must be between 12 bytes and 6.5 MB.' };
  }

  if (mimeType === 'image/jpeg') {
    const valid = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    return valid ? { ok: true } : { ok: false, reason: 'Uploaded file content does not match JPEG format.' };
  }
  if (mimeType === 'image/png') {
    const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const valid = buffer.subarray(0, 8).equals(sig);
    return valid ? { ok: true } : { ok: false, reason: 'Uploaded file content does not match PNG format.' };
  }
  if (mimeType === 'image/webp') {
    const riff = buffer.subarray(0, 4).toString('ascii') === 'RIFF';
    const webp = buffer.subarray(8, 12).toString('ascii') === 'WEBP';
    return riff && webp ? { ok: true } : { ok: false, reason: 'Uploaded file content does not match WebP format.' };
  }
  if (mimeType === 'application/pdf') {
    const valid = buffer.subarray(0, 5).toString('ascii') === '%PDF-';
    return valid ? { ok: true } : { ok: false, reason: 'Uploaded file content does not match PDF format.' };
  }
  return { ok: false, reason: 'Unsupported file type.' };
}

const finiteAmount = z.number().finite().min(-1_000_000_000).max(1_000_000_000);

const assistantRequestSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(4000),
      }),
    )
    .max(12)
    .optional(),
  financialContext: z.object({
    currency: z.string().max(10),
    selectedMonth: z.string().regex(/^\d{4}-\d{2}$/),
    monthlyIncome: finiteAmount,
    monthlyExpenses: finiteAmount,
    monthlySavings: finiteAmount,
    totalBalance: finiteAmount,
    budgetUtilizationPct: z.number().finite().min(0).max(10000),
    topCategories: z
      .array(
        z.object({
          category: z.string().max(60),
          spent: finiteAmount,
          budgetLimit: finiteAmount.optional(),
        }),
      )
      .max(20),
    accounts: z
      .array(
        z.object({
          name: z.string().max(80),
          type: z.string().max(30),
          balance: finiteAmount,
        }),
      )
      .max(20),
    upcomingBills: z
      .array(
        z.object({
          title: z.string().max(100),
          amount: finiteAmount,
          nextDueDate: z.string().max(20),
          frequency: z.string().max(20),
        }),
      )
      .max(20),
    goals: z
      .array(
        z.object({
          name: z.string().max(100),
          currentAmount: finiteAmount,
          targetAmount: finiteAmount,
          deadline: z.string().max(20),
        }),
      )
      .max(20),
    recentTransactions: z
      .array(
        z.object({
          date: z.string().max(20),
          type: z.string().max(20),
          category: z.string().max(60),
          description: z.string().max(120),
          amount: finiteAmount,
        }),
      )
      .max(25),
    monthlyTrend: z
      .array(
        z.object({
          month: z.string().max(20),
          income: finiteAmount,
          expenses: finiteAmount,
        }),
      )
      .max(12),
  }),
});

const receiptScanSchema = z.object({
  imageBase64: z.string().min(16).max(9_200_000),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  defaultCurrency: z.string().max(10).optional(),
  categories: z.array(z.string().max(50)).max(30).optional(),
});

const extractedReceiptSchema = z.object({
  merchant: z.string().default('Unknown Merchant'),
  date: z.string().default(''),
  totalAmount: z.number().finite().nonnegative().max(1_000_000_000).default(0),
  currency: z.string().default('INR'),
  suggestedCategory: z.string().default('Other Expense'),
  summary: z.string().default(''),
  lineItems: z
    .array(
      z.object({
        name: z.string(),
        amount: z.number().finite().max(1_000_000_000),
      }),
    )
    .default([]),
});

function formatApiErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('401')) {
    return {
      status: 502,
      message: 'AI service key could not be verified. Please check your GEMINI_API_KEY environment variable.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'AI service rate limit reached. Please wait a moment and try again.',
    };
  }
  return {
    status: 500,
    message: 'Unable to process AI request right now. Please try again.',
  };
}

export async function processAssistantRequest(uid: string, rawBody: unknown): Promise<ApiResult> {
  if (isRateLimited(`assistant:${uid}`, 20, 60_000)) {
    return {
      status: 429,
      body: { error: 'Too many AI requests in a minute. Please wait briefly and retry.' },
    };
  }

  const ai = getGenAI();
  if (!ai) {
    return {
      status: 503,
      body: {
        error: 'Gemini API key is not configured on the server. Set GEMINI_API_KEY in your environment variables.',
      },
    };
  }

  const parsed = assistantRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return { status: 400, body: { error: 'Invalid assistant request payload.' } };
  }

  const { message, history = [], financialContext } = parsed.data;
  const contextText = JSON.stringify(financialContext, null, 2);

  const systemInstruction = [
    'You are SpendWise AI, a clear, practical, accurate personal finance analyst inside the SpendWise AI dashboard.',
    'Use ONLY the verified financial data provided in the context JSON. Perform exact arithmetic from those numbers and never invent transactions or balances.',
    `Always format currency amounts using the user's currency code (${financialContext.currency}) and ₹ symbol with Indian lakh/crore grouping when currency is INR.`,
    'Keep answers structured, concise, and actionable: use short headings, bullet points, and clear currency comparisons.',
    'Do not give legal/tax representation guarantees or claim access to external bank accounts.',
    'When asked for a monthly summary, include Income, Expenses, Net Savings, Savings Rate, Top Categories vs Budget, Upcoming Bills, and 3 concrete optimization actions.',
  ].join(' ');

  const historyText =
    history.length > 0
      ? history
          .slice(-8)
          .map((m) => `${m.role === 'user' ? 'User' : 'SpendWise AI'}: ${m.content}`)
          .join('\n\n')
      : '';

  const promptParts = [
    `CURRENT USER FINANCIAL SNAPSHOT (${financialContext.selectedMonth}):\n${contextText}`,
    historyText ? `RECENT CONVERSATION:\n${historyText}` : '',
    `USER QUESTION:\n${message}`,
  ].filter(Boolean);

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: promptParts.join('\n\n---\n\n'),
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const reply = interaction.output_text?.trim();
    if (!reply) {
      return { status: 502, body: { error: 'No response text was returned by the AI model.' } };
    }

    return { status: 200, body: { reply } };
  } catch (err) {
    console.error('Assistant AI error:', err);
    const { status, message: errMsg } = formatApiErrorMessage(err);
    return { status, body: { error: errMsg } };
  }
}

export async function processScanReceiptRequest(uid: string, rawBody: unknown): Promise<ApiResult> {
  if (isRateLimited(`receipt:${uid}`, 10, 60_000)) {
    return {
      status: 429,
      body: { error: 'Too many receipt scans in a minute. Please wait briefly and retry.' },
    };
  }

  const ai = getGenAI();
  if (!ai) {
    return {
      status: 503,
      body: {
        error: 'Gemini API key is not configured on the server. Set GEMINI_API_KEY in your environment variables.',
      },
    };
  }

  const parsed = receiptScanSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      status: 400,
      body: { error: 'Please upload a valid receipt image (JPG, PNG, WebP) or PDF.' },
    };
  }

  const { imageBase64, mimeType, defaultCurrency = 'INR', categories = [] } = parsed.data;
  const magicCheck = verifyFileMagicBytes(imageBase64, mimeType);
  if (!magicCheck.ok) {
    return { status: 400, body: { error: magicCheck.reason } };
  }

  const categoryList =
    categories.length > 0
      ? categories.join(', ')
      : 'Food & Dining, Groceries, Housing & Rent, Utilities, Transportation, Healthcare, Shopping, Entertainment, Travel, Education, Subscriptions, Insurance, Other Expense';

  const todayIso = new Date().toISOString().slice(0, 10);

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are an accurate receipt OCR extraction engine. Read the uploaded receipt or invoice carefully and return strictly structured JSON with merchant name, ISO date (YYYY-MM-DD), grand total amount paid, 3-letter currency code, best matching category from the provided list, a brief 1-sentence summary, and up to 10 extracted line items.',
      input: [
        {
          type: mimeType === 'application/pdf' ? 'document' : 'image',
          mime_type: mimeType,
          data: imageBase64,
        },
        {
          type: 'text',
          text: `Extract receipt details as JSON. If the date is missing or unclear, use ${todayIso}. If the currency symbol is missing, assume ${defaultCurrency}. Choose suggestedCategory strictly from: ${categoryList}.`,
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            merchant: { type: 'string', description: 'Store or vendor name' },
            date: { type: 'string', description: 'Transaction date in YYYY-MM-DD format' },
            totalAmount: { type: 'number', description: 'Final total amount paid' },
            currency: { type: 'string', description: '3-letter currency code' },
            suggestedCategory: { type: 'string', description: 'Best matching expense category' },
            summary: { type: 'string', description: 'Short summary of receipt items' },
            lineItems: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  amount: { type: 'number' },
                },
                required: ['name', 'amount'],
              },
            },
          },
          required: ['merchant', 'date', 'totalAmount', 'currency', 'suggestedCategory', 'summary', 'lineItems'],
        },
      },
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      return { status: 502, body: { error: 'Receipt OCR could not extract any details from this file.' } };
    }

    const jsonParsed = JSON.parse(rawText);
    const validated = extractedReceiptSchema.safeParse(jsonParsed);
    if (!validated.success) {
      return {
        status: 502,
        body: { error: 'Receipt data format could not be verified. Please retry with a clearer photo.' },
      };
    }

    const result = validated.data;
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(result.date) ? result.date : todayIso;
    return {
      status: 200,
      body: {
        merchant: result.merchant.trim().slice(0, 120) || 'Unknown Merchant',
        date: validDate,
        totalAmount: Number(result.totalAmount.toFixed(2)),
        currency: (result.currency || defaultCurrency).toUpperCase().slice(0, 10),
        suggestedCategory: result.suggestedCategory.trim().slice(0, 50) || 'Other Expense',
        summary: result.summary.trim().slice(0, 500),
        lineItems: result.lineItems.slice(0, 10),
      },
    };
  } catch (err) {
    console.error('Receipt OCR error:', err);
    const { status, message: errMsg } = formatApiErrorMessage(err);
    return { status, body: { error: errMsg } };
  }
}
