// Generic http_request tool with SSRF guard and manual redirect validation.
import { assertPublicUrl, assertPublicUrlResolved } from './net-guard.js';

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 MaxAI/1.0';
const ALLOWED_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD']);

export async function httpRequest(args = {}, { fetchImpl = globalThis.fetch, timeoutMs = 20000 } = {}) {
  const method = String(args.method || 'GET').toUpperCase();
  if (!ALLOWED_METHODS.has(method)) {
    throw new Error('method must be one of GET, POST, PUT, PATCH, DELETE, HEAD.');
  }
  let current = await assertPublicUrlResolved(args.url);
  const maxChars = Math.max(200, Math.min(Number(args.max_chars) || 8000, 30000));

  const headers = { 'User-Agent': UA, Accept: 'text/html,application/json,text/plain;q=0.9,*/*;q=0.5' };
  if (args.headers && typeof args.headers === 'object') {
    for (const [key, value] of Object.entries(args.headers).slice(0, 30)) {
      if (!/^[A-Za-z0-9-]+$/.test(key)) throw new Error(`Invalid header name: ${key}`);
      if (/[\r\n]/.test(String(value))) throw new Error(`Invalid header value for ${key}`);
      headers[key] = String(value);
    }
  }

  let body;
  if (args.body !== undefined && args.body !== null && method !== 'GET' && method !== 'HEAD') {
    if (typeof args.body === 'string') {
      body = args.body;
    } else {
      body = JSON.stringify(args.body);
      if (!headers['Content-Type'] && !headers['content-type']) headers['Content-Type'] = 'application/json';
    }
  }

  let res;
  for (let hop = 0; hop <= 3; hop++) {
    res = await fetchImpl(current.href, {
      method,
      headers,
      body,
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const location = res.headers?.get?.('location');
      if (!location) break;
      if (hop === 3) throw new Error('Too many redirects.');
      current = await assertPublicUrlResolved(new URL(location, current).href);
      continue;
    }
    break;
  }

  const raw = await res.text();
  const truncated = raw.length > maxChars;
  const text = truncated ? `${raw.slice(0, maxChars)}\n... [truncated ${raw.length - maxChars} chars]` : raw;
  const contentType = res.headers?.get?.('content-type') || '';
  return `HTTP ${res.status}${contentType ? ` (${contentType})` : ''} — ${method} ${current.href}\n\n${text}`;
}
