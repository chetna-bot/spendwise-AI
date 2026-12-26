import type { IncomingMessage, ServerResponse } from 'http';
import { setApiSecurityHeaders } from '../server/ai-handlers.js';

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  setApiSecurityHeaders(res);
  res.setHeader('Content-Type', 'application/json');

  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed.' }));
    return;
  }

  res.statusCode = 200;
  res.end(JSON.stringify({ status: 'ok' }));
}
