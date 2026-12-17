/**
 * HTTP face for the workbench page (same-origin fetch from the DSH web page).
 *   GET  /api/ar-workbench/state   -> full computed view
 *   POST /api/ar-workbench/ops     -> { op, args } -> { ok, value } | { ok: false, error }
 * The same service methods back the agent tool, so the UI and the tool never diverge.
 */
import { OPS } from './ar-service.js';

export const API_PREFIX = '/api/ar-workbench';
const MAX_BODY = 8 * 1024 * 1024;

function json(res, status, body) {
  const text = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(text);
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new Error('请求体太大');
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  if (!text.trim()) return {};
  return JSON.parse(text);
}

export function createHandler(service) {
  return async function handler(req, res) {
    try {
      const url = new URL(req.url, 'http://local');
      const path = url.pathname.slice(API_PREFIX.length) || '/';
      if (req.method === 'GET' && (path === '/' || path === '/state')) return json(res, 200, service.view());
      if (req.method === 'GET' && path === '/health') return json(res, 200, { ok: true, today: service.today() });
      if (req.method === 'POST' && path === '/ops') {
        const body = await readJson(req);
        const op = body?.op;
        if (typeof op !== 'string' || !OPS.has(op)) return json(res, 404, { ok: false, error: `未知操作：${op}` });
        const value = await service[op](body.args || {}, { via: 'page' });
        return json(res, 200, { ok: true, value });
      }
      return json(res, 404, { ok: false, error: 'not found' });
    } catch (error) {
      return json(res, 400, { ok: false, error: error?.message || String(error) });
    }
  };
}
