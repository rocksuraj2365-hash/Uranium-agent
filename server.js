#!/usr/bin/env node
// Uranium Agent web server: built-in http, static chat UI, JSON API.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnvFile } from './src/env.js';
import { loadConfig } from './src/config.js';
import { createProvider, ProviderError } from './src/provider.js';
import { SessionStore } from './src/sessions.js';
import { createAgent, PENDING } from './src/agent.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_BODY_BYTES = 1024 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Request body too large.'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(data && typeof data === 'object' ? data : {});
      } catch {
        reject(Object.assign(new Error('Invalid JSON body.'), { statusCode: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(req, res, pathname) {
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const abs = path.resolve(PUBLIC_DIR, rel);
  if (!abs.startsWith(PUBLIC_DIR + path.sep) && abs !== path.join(PUBLIC_DIR, 'index.html')) {
    res.writeHead(403).end('Forbidden');
    return true;
  }
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return false;
  const ext = path.extname(abs).toLowerCase();
  const data = fs.readFileSync(abs);
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': data.length,
    'Cache-Control': 'no-cache',
  });
  res.end(data);
  return true;
}

function resultPayload(result) {
  const session = result.session;
  return {
    sessionId: result.sessionId,
    status: result.status,
    reply: result.reply ?? null,
    approval: result.approval ?? null,
    messages: session?.messages ?? [],
    title: session?.title ?? null,
  };
}

export function createAppServer({ config, provider, store, agent }) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = decodeURIComponent(url.pathname);
    const method = req.method || 'GET';

    try {
      if (method === 'GET' && pathname === '/health') {
        return sendJson(res, 200, {
          ok: true,
          provider: config.provider?.provider ?? null,
          model: config.provider?.model ?? null,
          providerError: config.provider ? null : config.providerError,
          autoApprove: config.autoApprove,
          workspace: config.workspaceRoot,
          uptimeSeconds: Math.round(process.uptime()),
        });
      }

      // API routes. Production deployments fail closed until AGENT_TOKEN is configured.
      if (pathname.startsWith('/api/')) {
        if (process.env.NODE_ENV === 'production' && !config.agentToken) {
          return sendJson(res, 503, { error: 'Server authentication is not configured.' });
        }
        if (config.agentToken) {
          const header = req.headers['x-agent-token'] || '';
          const auth = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
          if (header !== config.agentToken && auth !== config.agentToken) {
            return sendJson(res, 401, { error: 'Unauthorized. Send x-agent-token header.' });
          }
        }

        if (!provider || !agent) {
          return sendJson(res, 503, {
            error: config.providerError || 'AI provider is not configured. Add a key to .env and restart.',
          });
        }

        if (method === 'GET' && pathname === '/api/sessions') {
          return sendJson(res, 200, { sessions: store.list() });
        }

        if (method === 'POST' && pathname === '/api/sessions') {
          const session = store.create({});
          return sendJson(res, 201, { session });
        }

        const sessionMatch = pathname.match(/^\/api\/sessions\/([^/]+)$/);
        if (sessionMatch) {
          const id = sessionMatch[1];
          if (method === 'GET') {
            const session = store.get(id);
            if (!session) return sendJson(res, 404, { error: 'Session not found.' });
            return sendJson(res, 200, { session });
          }
          if (method === 'DELETE') {
            const ok = store.delete(id);
            if (!ok) return sendJson(res, 404, { error: 'Session not found.' });
            return sendJson(res, 200, { ok: true });
          }
        }

        if (method === 'POST' && pathname === '/api/chat') {
          const body = await readJsonBody(req);
          const message = String(body.message ?? '').trim();
          if (!message) return sendJson(res, 400, { error: 'message is required.' });
          if (message.length > 32000) return sendJson(res, 400, { error: 'message is too long (max 32000 chars).' });
          let sessionId = body.sessionId || null;
          if (sessionId && !store.get(sessionId)) return sendJson(res, 404, { error: 'Session not found.' });
          if (sessionId && store.get(sessionId).pending) {
            return sendJson(res, 409, { error: 'This session has a pending approval. Approve or deny it first.' });
          }
          if (!sessionId) sessionId = null;
          const result = await agent.run(sessionId, message);
          return sendJson(res, 200, resultPayload(result));
        }

        if (method === 'POST' && pathname === '/api/approve') {
          const body = await readJsonBody(req);
          const { sessionId, approvalId } = body;
          if (!sessionId) return sendJson(res, 400, { error: 'sessionId is required.' });
          const session = store.get(sessionId);
          if (!session) return sendJson(res, 404, { error: 'Session not found.' });
          if (!session.pending) return sendJson(res, 409, { error: 'No pending approval for this session.' });
          if (approvalId && approvalId !== session.pending.id) {
            return sendJson(res, 409, { error: 'Approval id does not match — it may already be handled.' });
          }
          const result = await agent.resume(sessionId, {
            approvalId: session.pending.id,
            approved: Boolean(body.approved),
          });
          return sendJson(res, 200, resultPayload(result));
        }

        return sendJson(res, 404, { error: 'Not found.' });
      }

      if (method === 'GET' || method === 'HEAD') {
        if (serveStatic(req, res, pathname)) return;
      }

      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    } catch (err) {
      if (res.headersSent) {
        try {
          res.end();
        } catch {
          /* ignore */
        }
        return;
      }
      const status = err?.statusCode || (err instanceof ProviderError ? 502 : 500);
      const message = err?.message || 'Internal server error';
      // Never log secrets or request bodies; only the error message.
      console.error(`[error] ${method} ${pathname}: ${message}`);
      sendJson(res, status, { error: message });
    }
  });
}

async function main() {
  loadEnvFile();
  const config = loadConfig();
  const store = new SessionStore(config.sessionsDir);
  let provider = null;
  let agent = null;
  if (config.provider) {
    provider = createProvider(config);
    agent = createAgent({ config, provider, store });
  } else {
    console.warn(`\n⚠ ${config.providerError || 'Provider not configured.'}\n  The UI will load, but chat is disabled until you add a key to .env.\n`);
  }

  const server = createAppServer({ config, provider, store, agent });
  server.on('error', (err) => {
    if (err?.code === 'EADDRINUSE') {
      console.error(`Port ${config.port} is already in use. Set PORT to a free port in .env and try again.`);
    } else {
      console.error(`Server error: ${err?.message || err}`);
    }
    process.exit(1);
  });
  server.listen(config.port, config.host, () => {
    const shownHost = config.host === '0.0.0.0' ? 'localhost' : config.host;
    console.log(`Uranium Agent running at http://${shownHost}:${config.port}`);
    if (provider) console.log(`Provider: ${provider.provider} / ${provider.model}`);
    console.log(`Workspace: ${config.workspaceRoot}`);
    console.log(`Approval guard: ${config.autoApprove ? 'OFF (AUTO_APPROVE=1)' : 'ON'}`);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`Failed to start server: ${err?.message || err}`);
    process.exit(1);
  });
}

export { PENDING };
