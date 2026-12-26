import type { IncomingMessage, ServerResponse } from 'http';
import {
  parseNodeRequestBody,
  processScanReceiptRequest,
  setApiSecurityHeaders,
  verifyBearerToken,
} from '../../server/ai-handlers.js';

function sendJson(res: ServerResponse, status: number, body: Record<string, unknown>): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
): Promise<void> {
  setApiSecurityHeaders(res);

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  const authResult = await verifyBearerToken(req.headers.authorization);
  if (!authResult.ok) {
    sendJson(res, authResult.result.status, authResult.result.body);
    return;
  }

  const bodyResult = await parseNodeRequestBody(req, 10 * 1024 * 1024);
  if (!bodyResult.ok) {
    sendJson(res, bodyResult.result.status, bodyResult.result.body);
    return;
  }

  const result = await processScanReceiptRequest(authResult.uid, bodyResult.body);
  sendJson(res, result.status, result.body);
}
