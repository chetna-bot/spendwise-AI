import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  processAssistantRequest,
  processScanReceiptRequest,
  setApiSecurityHeaders,
  verifyBearerToken,
} from './server/ai-handlers.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface AuthRequest extends Request {
  uid?: string;
}

const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  const authResult = await verifyBearerToken(req.headers.authorization);
  if (!authResult.ok) {
    res.status(authResult.result.status).json(authResult.result.body);
    return;
  }
  req.uid = authResult.uid;
  next();
};

async function createApp() {
  const app = express();
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    if (req.path.startsWith('/api/')) {
      setApiSecurityHeaders(res);
    } else {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    }
    next();
  });

  app.post('/api/ai/assistant', express.json({ limit: '512kb' }), requireAuth, async (req: AuthRequest, res: Response) => {
    const result = await processAssistantRequest(req.uid!, req.body);
    res.status(result.status).json(result.body);
  });

  app.post('/api/ai/scan-receipt', express.json({ limit: '10mb' }), requireAuth, async (req: AuthRequest, res: Response) => {
    const result = await processScanReceiptRequest(req.uid!, req.body);
    res.status(result.status).json(result.body);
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
