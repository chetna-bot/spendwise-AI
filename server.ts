import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { z } from 'zod';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const adminApp = getApps().length
  ? getApp()
  : initializeApp({
      projectId: firebaseConfig.projectId,
    });
const adminAuth = getAuth(adminApp);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing authentication token.' });
    return;
  }

  try {
    req.user = await adminAuth.verifyIdToken(token);
    next();
  } catch (err) {
    console.error('Token verification failed:', err);
    res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
  }
};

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
      message: 'AI service key could not be verified. Please check your Gemini API key in Settings > Secrets.',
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

async function createApp() {
  const app = express();
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store');
    }
    next();
  });

  app.post('/api/ai/assistant', express.json({ limit: '512kb' }), requireAuth, async (req: AuthRequest, res: Response) => {
    if (isRateLimited(`assistant:${req.user!.uid}`, 20, 60_000)) {
      res.status(429).json({ error: 'Too many AI requests in a minute. Please wait briefly and retry.' });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const parsed = assistantRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid assistant request payload.' });
      return;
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
        res.status(502).json({ error: 'No response text was returned by the AI model.' });
        return;
      }

      res.json({ reply });
    } catch (err) {
      console.error('Assistant AI error:', err);
      const { status, message: errMsg } = formatApiErrorMessage(err);
      res.status(status).json({ error: errMsg });
    }
  });

  app.post('/api/ai/scan-receipt', express.json({ limit: '10mb' }), requireAuth, async (req: AuthRequest, res: Response) => {
    if (isRateLimited(`receipt:${req.user!.uid}`, 10, 60_000)) {
      res.status(429).json({ error: 'Too many receipt scans in a minute. Please wait briefly and retry.' });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const parsed = receiptScanSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please upload a valid receipt image (JPG, PNG, WebP) or PDF under 6.5 MB.' });
      return;
    }

    const { imageBase64, mimeType, defaultCurrency = 'INR', categories = [] } = parsed.data;
    const magicCheck = verifyFileMagicBytes(imageBase64, mimeType);
    if (!magicCheck.ok) {
      res.status(400).json({ error: magicCheck.reason });
      return;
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
        res.status(502).json({ error: 'Receipt OCR could not extract any details from this file.' });
        return;
      }

      const jsonParsed = JSON.parse(rawText);
      const validated = extractedReceiptSchema.safeParse(jsonParsed);
      if (!validated.success) {
        res.status(502).json({ error: 'Receipt data format could not be verified. Please retry with a clearer photo.' });
        return;
      }

      const result = validated.data;
      const validDate = /^\d{4}-\d{2}-\d{2}$/.test(result.date) ? result.date : todayIso;
      res.json({
        merchant: result.merchant.trim().slice(0, 120) || 'Unknown Merchant',
        date: validDate,
        totalAmount: Number(result.totalAmount.toFixed(2)),
        currency: (result.currency || defaultCurrency).toUpperCase().slice(0, 10),
        suggestedCategory: result.suggestedCategory.trim().slice(0, 50) || 'Other Expense',
        summary: result.summary.trim().slice(0, 500),
        lineItems: result.lineItems.slice(0, 10),
      });
    } catch (err) {
      console.error('Receipt OCR error:', err);
      const { status, message: errMsg } = formatApiErrorMessage(err);
      res.status(status).json({ error: errMsg });
    }
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`SpendWise AI server running on http://0.0.0.0:${port}`);
  });
}

createApp().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
