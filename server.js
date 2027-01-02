#!/usr/bin/env node
// Max AI web server: built-in http, static chat UI, JSON API.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnvFile } from './src/env.js';
import { loadConfig } from './src/config.js';
import { createProvider, ProviderError } from './src/provider.js';
import { SessionStore } from './src/sessions.js';
import { createAgent, PENDING } from './src/agent.js';
import { createAuth, getClientIp, parseCookies } from './src/auth.js';
import {
  listGeneratedFiles,
  resolveGeneratedFile,
  deleteGeneratedFile,
  readZipEntries,
  SandboxError as FileSandboxError,
} from './src/tools/files.js';
import { resolveSafePath, SandboxError as PathSandboxError } from './src/tools/sandbox.js';
import { applyRuntimeSettings, publicSettings, validateSettingsPatch, saveSettingsPatch } from './src/settings.js';
import {
  WikiError,
  listMemoryPages,
  readMemoryPage,
  writeMemoryPage,
  deleteMemoryPage,
  listSkillCards,
  readSkillFile,
} from './src/wiki.js';
import { SubagentProfileStore } from './src/subagent-profiles.js';
import { HostingStore, HostingError, resolvePublicBase } from './src/hosting.js';
import { searchGameAssets, createGameHandlers } from './src/tools/game.js';
import { loadAssetThumb, loadAssetFile, listGameAssetCategories, GAME_ASSET_COUNT } from './src/game-assets.js';
import { AutomationStore, createScheduler, runAutomationNow, formatAutomation } from './src/automations.js';
import {
  GoogleOAuthError,
  OAUTH_STATE_COOKIE,
  buildGoogleAuthUrl,
  clearOAuthStateCookie,
  createOAuthState,
  exchangeGoogleCode,
  oauthStateCookie,
  resolveGoogleRedirectUri,
  verifyGoogleIdToken,
  verifyOAuthState,
} from './src/google-oauth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_BODY_BYTES = 1024 * 1024;
const MAX_SITE_BODY_BYTES = 40 * 1024 * 1024;
let PKG_VERSION = '1.0.0';
try {
  PKG_VERSION = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8')).version || PKG_VERSION;
} catch { /* ignore */ }

const PREVIEW_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.markdown': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.log': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.yaml': 'text/yaml; charset=utf-8',
  '.yml': 'text/yaml; charset=utf-8',
  '.py': 'text/x-python; charset=utf-8',
  '.sh': 'text/x-shellscript; charset=utf-8',
  '.ts': 'text/plain; charset=utf-8',
  '.tsx': 'text/plain; charset=utf-8',
  '.jsx': 'text/plain; charset=utf-8',
  '.sql': 'text/plain; charset=utf-8',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.zip': 'application/zip',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

const PREVIEW_BLOCKED_PREFIXES = ['.git', 'node_modules', 'data/sessions'];
const PREVIEW_BLOCKED_FILES = new Set(['.env', 'data/settings.json', 'data/agents.json', 'data/automations.json', 'data/subagent-jobs.json']);

function sendInlinePreview(req, res, abs, stat) {
  const ext = path.extname(abs).toLowerCase();
  const type = PREVIEW_TYPES[ext] || 'application/octet-stream';
  const safeName = path.basename(abs).replace(/["\\\r\n]/g, '_');
  const headers = {
    'Content-Type': type,
    'Content-Disposition': `inline; filename="${safeName}"`,
    'Cache-Control': 'no-store',
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
  };
  const range = String(req.headers.range || '').trim();
  if (range && /^bytes=\d*-\d*$/.test(range)) {
    const [startRaw, endRaw] = range.slice(6).split('-');
    let start = startRaw === '' ? null : Number(startRaw);
    let end = endRaw === '' ? null : Number(endRaw);
    if (start === null && end !== null) {
      start = Math.max(0, stat.size - end);
      end = stat.size - 1;
    } else {
      if (start === null) start = 0;
      if (end === null || end >= stat.size) end = stat.size - 1;
    }
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= stat.size) {
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
      res.end();
      return;
    }
    headers['Content-Range'] = `bytes ${start}-${end}/${stat.size}`;
    headers['Content-Length'] = end - start + 1;
    res.writeHead(206, headers);
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(abs, { start, end }).pipe(res);
    return;
  }
  headers['Content-Length'] = stat.size;
  res.writeHead(200, headers);
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(abs).pipe(res);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

function sendHtml(res, status, html, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': Buffer.byteLength(html),
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(html);
}

function redirect(res, location, extraHeaders = {}) {
  res.writeHead(302, { Location: location, 'Cache-Control': 'no-store', ...extraHeaders });
  res.end();
}

function sendErrorPage(res, status, title, message, extraHeaders = {}) {
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Max AI — ${title}</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #0b0f14; color: #e6edf5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 24px; }
  .card { max-width: 480px; width: 100%; background: #10161e; border: 1px solid #1f2a38; border-radius: 16px; padding: 28px; box-shadow: 0 20px 60px rgba(0,0,0,.35); }
  .mark { font-size: 38px; filter: drop-shadow(0 0 16px rgba(126,231,135,.45)); }
  h1 { font-size: 22px; margin: 10px 0 8px; }
  p { color: #8b9bb0; line-height: 1.55; margin: 0 0 16px; }
  a { display: inline-block; color: #0b0f14; background: #7ee787; text-decoration: none; font-weight: 600; border-radius: 10px; padding: 9px 14px; font-size: 13.5px; }
</style></head>
<body><div class="card"><div class="mark">⚡</div><h1>${title}</h1><p>${message}</p><a href="/login">Back to login</a></div></body></html>`;
  return sendHtml(res, status, html, extraHeaders);
}

const FAIL_CLOSED_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Max AI — setup required</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #0b0f14; color: #e6edf5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 24px; }
  .card { max-width: 520px; width: 100%; background: #10161e; border: 1px solid #1f2a38; border-radius: 16px; padding: 28px; box-shadow: 0 20px 60px rgba(0,0,0,.35); }
  .mark { font-size: 38px; filter: drop-shadow(0 0 16px rgba(126,231,135,.45)); }
  h1 { font-size: 22px; margin: 10px 0 8px; }
  p { color: #8b9bb0; line-height: 1.55; margin: 0 0 12px; }
  code { background: #151d28; border: 1px solid #1f2a38; border-radius: 6px; padding: 2px 6px; font-family: ui-monospace, Menlo, Consolas, monospace; color: #7ee787; }
</style></head>
<body><div class="card"><div class="mark">⚡</div><h1>Authentication required</h1>
<p>This production deployment is locked down because authentication is not configured.</p>
<p>Set <code>ACCESS_TOKEN</code> or <code>GOOGLE_CLIENT_ID</code> + <code>GOOGLE_CLIENT_SECRET</code> in the environment (for example on Render) and redeploy. Until then, all routes fail closed.</p>
</div></body></html>`;

function serveLoginPage(res, { googleLogin = false } = {}) {
  try {
    let html = fs.readFileSync(path.join(PUBLIC_DIR, 'login.html'), 'utf8');
    const googleButton = googleLogin
      ? `<a class="btn google-btn" href="/auth/google"><span class="google-mark">G</span> Sign in with Google</a>
        <div class="login-divider"><span>or use access token</span></div>`
      : '';
    html = html.replace('<!-- GOOGLE_BUTTON -->', googleButton);
    return sendHtml(res, 200, html);
  } catch {
    return sendHtml(res, 500, 'Login page missing.');
  }
}

function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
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

function requestOrigin(req) {
  const forwarded = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const proto = forwarded || (req.socket && req.socket.encrypted ? 'https' : 'http');
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost').split(',')[0].trim();
  return `${proto}://${host}`;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function serveHostedSitesIndex(res, hosting, publicBase) {
  const sites = hosting.listSites();
  const items = sites.length
    ? sites
        .map((site) => {
          const href = `${publicBase}/sites/${site.slug}/`;
          return `<li><a href="/sites/${encodeURIComponent(site.slug)}/">${escapeHtml(site.title)}</a> <code>/${escapeHtml(site.slug)}/</code> <span>${escapeHtml(site.updatedAt || '')}</span></li>`;
        })
        .join('\n')
    : '<li class="muted">No sites hosted yet. Ask Max AI to build and host a website.</li>';
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Max AI — Hosted sites</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; background: #0b0f14; color: #e6edf5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 32px 18px; }
  .wrap { max-width: 760px; margin: 0 auto; }
  h1 { font-size: 24px; margin: 0 0 6px; }
  p { color: #8b9bb0; margin: 0 0 20px; }
  ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 10px; }
  li { background: #10161e; border: 1px solid #1f2a38; border-radius: 12px; padding: 14px 16px; display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
  a { color: #7ee787; font-weight: 600; text-decoration: none; }
  a:hover { text-decoration: underline; }
  code { background: #151d28; border: 1px solid #1f2a38; border-radius: 6px; padding: 2px 6px; color: #8b9bb0; font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 12px; }
  li span { color: #6b7a8c; font-size: 12px; margin-left: auto; }
  .muted { color: #8b9bb0; }
</style></head>
<body><div class="wrap"><h1>🌍 Hosted sites</h1><p>Public static/SPA sites hosted by Max AI.</p><ul>${items}</ul></div></body></html>`;
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': Buffer.byteLength(html),
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(html);
}

function serveHostedSite(req, res, hosting, slug, restPath) {
  let resolved;
  try {
    resolved = hosting.resolveRequest(slug, restPath);
  } catch (err) {
    if (err instanceof HostingError) {
      res.writeHead(err.statusCode || 404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(err.statusCode === 403 ? 'Forbidden' : 'Not found');
      return;
    }
    throw err;
  }
  const ext = path.extname(resolved.abs).toLowerCase();
  const headers = {
    'Content-Type': resolved.contentType,
    'Content-Length': resolved.stat.size,
    'Cache-Control': ext === '.html' || ext === '.htm' ? 'no-cache' : 'public, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
  };
  res.writeHead(200, headers);
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(resolved.abs).pipe(res);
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

function wantsEventStream(req, body) {
  if (body && body.stream === true) return true;
  return String(req.headers.accept || '').toLowerCase().includes('text/event-stream');
}

function startEventStream(res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  if (typeof res.flushHeaders === 'function') res.flushHeaders();
  let closed = false;
  let ping = null;
  res.on('close', () => {
    closed = true;
    if (ping) clearInterval(ping);
  });
  // Keep SSE connections alive through proxies (Render/Cloudflare) during long tool/model calls.
  ping = setInterval(() => {
    if (closed || res.writableEnded) return;
    try {
      res.write(': ping\n\n');
    } catch {
      closed = true;
    }
  }, 15000);
  if (typeof ping.unref === 'function') ping.unref();
  return {
    send(event) {
      if (closed || res.writableEnded) return;
      try {
        res.write(`data: ${JSON.stringify(event)}\n\n`);
      } catch {
        closed = true;
      }
    },
    end() {
      if (ping) clearInterval(ping);
      if (closed || res.writableEnded) return;
      try {
        res.end();
      } catch {
        /* ignore */
      }
    },
  };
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
    autoApprove: Boolean(session?.autoApprove),
  };
}

export function createAppServer({ config, provider, store, agent, fetchImpl = globalThis.fetch }) {
  const authToken = config.authToken ?? config.accessToken ?? config.agentToken ?? '';
  const googleEnabled =
    config.googleEnabled ?? Boolean(config.googleClientId && config.googleClientSecret);
  const auth = createAuth({
    token: authToken,
    sessionSecret: authToken || config.googleClientSecret || '',
    googleEnabled,
    isProduction: config.isProduction ?? (process.env.NODE_ENV === 'production' || Boolean(process.env.RENDER)),
    disabled: ['1', 'true', 'yes', 'on'].includes(String(process.env.AUTH_DISABLED || '').toLowerCase()),
  });
  if (!auth.enabled && !auth.failClosed) {
    console.warn('⚠ ACCESS_TOKEN / Google OAuth is not set — authentication is disabled (local development only).');
  }
  const hosting = new HostingStore({
    workspaceRoot: config.workspaceRoot,
    sitesDir: config.sitesDir,
    dataFile: config.sitesFile,
    env: config.env || process.env,
    fetchImpl,
  });
  const subagentClients = new Set();
  const broadcastSubagentEvent = (event) => {
    for (const client of subagentClients) {
      try {
        client.send(event);
      } catch {
        /* ignore closed client */
      }
    }
  };
  if (agent?.runtime?.setEventSink) agent.runtime.setEventSink(broadcastSubagentEvent);

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = decodeURIComponent(url.pathname);
    const method = req.method || 'GET';

    try {
      applyRuntimeSettings(config);
      // Public hosted sites: no authentication, available even when auth is enabled.
      if ((method === 'GET' || method === 'HEAD') && (pathname === '/sites' || pathname === '/sites/')) {
        return serveHostedSitesIndex(res, hosting, resolvePublicBase(config.env || process.env, requestOrigin(req)));
      }
      if (pathname.startsWith('/sites/')) {
        if (method !== 'GET' && method !== 'HEAD') {
          res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' });
          return res.end('Method not allowed');
        }
        const rest = pathname.slice('/sites/'.length);
        const slash = rest.indexOf('/');
        const rawSlug = slash === -1 ? rest : rest.slice(0, slash);
        const sitePath = slash === -1 ? '' : rest.slice(slash + 1);
        if (!rawSlug) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          return res.end('Not found');
        }
        if (slash === -1) {
          // Canonical trailing slash so relative asset URLs resolve inside the site.
          res.writeHead(302, { Location: `/sites/${encodeURIComponent(rawSlug)}/` });
          return res.end();
        }
        return serveHostedSite(req, res, hosting, rawSlug, sitePath);
      }
      // Production without ACCESS_TOKEN: fail closed on every route.
      if (auth.failClosed) {
        const wantsJson =
          pathname.startsWith('/api/') ||
          pathname === '/health' ||
          String(req.headers.accept || '').includes('application/json');
        if (wantsJson) {
          return sendJson(res, 503, {
            error: 'Server authentication is not configured. Set ACCESS_TOKEN or Google OAuth credentials.',
          });
        }
        return sendHtml(res, 503, FAIL_CLOSED_HTML);
      }

      // Public health endpoint (no auth).
      if (method === 'GET' && pathname === '/health') {
        const providerInfo = config.provider || null;
        const keyCounts = {};
        const fallbackProviders = [];
        if (providerInfo) {
          keyCounts[providerInfo.provider] = Array.isArray(providerInfo.apiKeys)
            ? providerInfo.apiKeys.length
            : 0;
          for (const fb of providerInfo.fallbacks || []) {
            keyCounts[fb.provider] = Array.isArray(fb.apiKeys) ? fb.apiKeys.length : 0;
            fallbackProviders.push(fb.provider);
          }
        }
        return sendJson(res, 200, {
          ok: true,
          provider: providerInfo?.provider ?? null,
          model: providerInfo?.model ?? null,
          providerError: providerInfo ? null : config.providerError,
          keyCounts,
          fallbackProviders,
          autoApprove: config.autoApprove,
          workspace: config.workspaceRoot,
          uptimeSeconds: Math.round(process.uptime()),
          authEnabled: auth.enabled,
        });
      }

      // Login/logout endpoints (public).
      if (method === 'GET' && pathname === '/login') {
        if (!auth.enabled) return redirect(res, '/');
        if (auth.hasValidCookie(req)) return redirect(res, '/');
        return serveLoginPage(res, { googleLogin: Boolean(config.googleClientId) });
      }

      // Google OAuth (public): start consent flow and handle callback.
      if (method === 'GET' && pathname === '/auth/google') {
        if (!googleEnabled) {
          return sendErrorPage(
            res,
            503,
            'Google sign-in unavailable',
            'Google OAuth is not configured on this server.'
          );
        }
        const state = createOAuthState();
        const redirectUri = resolveGoogleRedirectUri(req, config);
        const location = buildGoogleAuthUrl({
          clientId: config.googleClientId,
          redirectUri,
          state,
        });
        return redirect(res, location, { 'Set-Cookie': oauthStateCookie(req, state) });
      }

      if (method === 'GET' && pathname === '/auth/google/callback') {
        const clearState = clearOAuthStateCookie(req);
        if (!googleEnabled) {
          return sendErrorPage(
            res,
            503,
            'Google sign-in unavailable',
            'Google OAuth is not configured on this server.',
            { 'Set-Cookie': clearState }
          );
        }
        const cookies = parseCookies(req.headers.cookie);
        const cookieState = cookies[OAUTH_STATE_COOKIE] || '';
        const queryState = url.searchParams.get('state') || '';
        if (!verifyOAuthState(cookieState, queryState)) {
          return sendErrorPage(
            res,
            400,
            'Sign-in expired',
            'Invalid or expired login state. Please try signing in with Google again.',
            { 'Set-Cookie': clearState }
          );
        }
        if (url.searchParams.get('error')) {
          return sendErrorPage(
            res,
            400,
            'Google sign-in cancelled',
            'Google sign-in was cancelled or denied.',
            { 'Set-Cookie': clearState }
          );
        }
        const code = url.searchParams.get('code') || '';
        if (!code) {
          return sendErrorPage(res, 400, 'Sign-in failed', 'Missing authorization code.', {
            'Set-Cookie': clearState,
          });
        }
        try {
          const redirectUri = resolveGoogleRedirectUri(req, config);
          const idToken = await exchangeGoogleCode({
            code,
            clientId: config.googleClientId,
            clientSecret: config.googleClientSecret,
            redirectUri,
            fetchImpl,
          });
          const profile = await verifyGoogleIdToken({
            idToken,
            clientId: config.googleClientId,
            fetchImpl,
          });
          const allowed = Array.isArray(config.allowedEmails) ? config.allowedEmails : [];
          if (!allowed.includes(profile.email)) {
            return sendErrorPage(
              res,
              403,
              'Access denied',
              'This Google account is not allowed to access this app.',
              { 'Set-Cookie': clearState }
            );
          }
          return redirect(res, '/', {
            'Set-Cookie': [clearState, auth.loginCookie(req)],
          });
        } catch (err) {
          const reason = err instanceof GoogleOAuthError ? err.code : 'oauth_failed';
          console.error(`[oauth] Google sign-in failed: ${reason}`);
          return sendErrorPage(
            res,
            401,
            'Sign-in failed',
            'Could not verify your Google account. Please try again.',
            { 'Set-Cookie': clearState }
          );
        }
      }

      if (method === 'POST' && pathname === '/api/login') {
        if (!auth.tokenEnabled) return sendJson(res, 400, { error: 'Token login is not configured.' });
        const rate = auth.checkLoginRate(getClientIp(req));
        if (!rate.allowed) {
          return sendJson(
            res,
            429,
            { error: 'Too many login attempts. Try again later.' },
            { 'Retry-After': String(Math.ceil(rate.retryAfterMs / 1000)) }
          );
        }
        const body = await readJsonBody(req);
        const supplied = typeof body.token === 'string' ? body.token.trim() : '';
        if (!supplied) return sendJson(res, 400, { error: 'token is required.' });
        if (!auth.safeEqual(supplied, auth.token)) {
          return sendJson(res, 401, { error: 'Invalid token.' });
        }
        return sendJson(res, 200, { ok: true }, { 'Set-Cookie': auth.loginCookie(req) });
      }

      if (method === 'POST' && pathname === '/api/logout') {
        return sendJson(res, 200, { ok: true }, { 'Set-Cookie': auth.clearCookie(req) });
      }

      // Standalone game asset library UI (public/game-assets/index.html).
      if ((method === 'GET' || method === 'HEAD') && (pathname === '/game-assets' || pathname === '/game-assets/')) {
        res.writeHead(302, { Location: '/game-assets/index.html' });
        return res.end();
      }

      // styles.css must load on the login page without authentication.
      if ((method === 'GET' || method === 'HEAD') && pathname === '/styles.css') {
        if (serveStatic(req, res, pathname)) return;
      }

      // Everything else requires auth when ACCESS_TOKEN is configured.
      if (auth.enabled) {
        const isApi = pathname.startsWith('/api/');
        if (!auth.isAuthenticated(req, { allowApiToken: isApi })) {
          if (isApi) {
            return sendJson(res, 401, { error: 'Unauthorized.' }, { 'WWW-Authenticate': 'Bearer' });
          }
          if (method === 'GET' || method === 'HEAD') return redirect(res, '/login');
          return sendJson(res, 401, { error: 'Unauthorized.' });
        }
      }

      // API routes.
      if (pathname.startsWith('/api/')) {
        const generatedDir = config.generatedDir || path.resolve(config.workspaceRoot, 'generated');
        const siteBase = () => resolvePublicBase(config.env || process.env, requestOrigin(req));
        const siteWithUrl = (site) => ({ ...site, url: `${siteBase()}/sites/${site.slug}/` });

        // ---- Hosting API ----
        if (method === 'GET' && pathname === '/api/sites') {
          return sendJson(res, 200, { sites: hosting.listSites().map(siteWithUrl) });
        }
        if (method === 'GET' && pathname === '/api/game-assets') {
          const q = url.searchParams.get('q') || '';
          const type = url.searchParams.get('type') || 'both';
          const category = url.searchParams.get('category') || '';
          const limitParam = url.searchParams.get('limit');
          const limit = limitParam ? Number(limitParam) : 300;
          const offset = Number(url.searchParams.get('offset') || 0);
          const result = await searchGameAssets({ query: q, type, category, limit, offset, fetchImpl });
          return sendJson(res, 200, {
            ...result,
            count: result.total,
            returned: result.assets.length,
            total: GAME_ASSET_COUNT,
            catalogCount: GAME_ASSET_COUNT,
            categories: listGameAssetCategories(),
          });
        }
        if (method === 'POST' && pathname === '/api/game-assets/bundle') {
          try {
            const body = await readJsonBody(req);
            const handlers = createGameHandlers({ config, fetchImpl });
            const result = await handlers.bundle_game_assets({ slug: body.slug, asset_ids: body.assetIds || body.asset_ids, all: body.all === true || body.all === 'true' });
            return sendJson(res, 200, result);
          } catch (err) {
            return sendJson(res, err?.status || 400, { error: err?.message || 'Could not bundle assets.' });
          }
        }
        const assetThumbMatch = pathname.match(/^\/api\/game-assets\/thumb\/([^/]+)$/);
        if ((method === 'GET' || method === 'HEAD') && assetThumbMatch) {
          const id = decodeURIComponent(assetThumbMatch[1]);
          try {
            const thumb = await loadAssetThumb(id, { config, fetchImpl, refresh: url.searchParams.get('refresh') === '1', allowLivePolyHaven: url.searchParams.get('ph') === '1' });
            if (!thumb) return sendJson(res, 404, { error: 'Asset not found.' });
            res.writeHead(200, {
              'Content-Type': thumb.contentType,
              'Content-Length': thumb.body.length,
              'Cache-Control': 'public, max-age=86400',
              'X-Asset-Source': thumb.source,
              'Access-Control-Allow-Origin': '*',
            });
            if (method === 'HEAD') return res.end();
            return res.end(thumb.body);
          } catch (err) {
            return sendJson(res, 502, { error: `Thumbnail unavailable: ${err.message}` });
          }
        }
        const assetFileMatch = pathname.match(/^\/api\/game-assets\/file\/([^/]+)$/);
        if ((method === 'GET' || method === 'HEAD') && assetFileMatch) {
          const id = decodeURIComponent(assetFileMatch[1]);
          const assetUrl = url.searchParams.get('url') || '';
          const kind = url.searchParams.get('kind') || 'auto';
          try {
            const file = await loadAssetFile({ id, url: assetUrl, config, fetchImpl, kind, refresh: url.searchParams.get('refresh') === '1' });
            if (file.error) return sendJson(res, file.status || 502, { error: file.error });
            res.writeHead(200, {
              'Content-Type': file.contentType || 'application/octet-stream',
              'Content-Length': file.body.length,
              'Content-Disposition': `inline; filename="${String(file.filename || id || 'asset').replace(/["\\]/g, '')}"`,
              'Cache-Control': 'public, max-age=86400',
              'X-Asset-Source': file.source || 'proxy',
              'Access-Control-Allow-Origin': '*',
            });
            if (method === 'HEAD') return res.end();
            return res.end(file.body);
          } catch (err) {
            return sendJson(res, 502, { error: `Asset file unavailable: ${err.message}` });
          }
        }
        if (method === 'POST' && pathname === '/api/sites') {
          const body = await readJsonBody(req, MAX_SITE_BODY_BYTES);
          const existed = body.slug ? hosting.hasSite(String(body.slug).trim()) : false;
          const site = hosting.createSite({
            slug: body.slug,
            title: body.title,
            files: body.files,
            directory: body.directory,
            entry: body.entry,
            kind: body.kind,
            genre: body.genre,
            theme: body.theme,
          });
          const withUrl = siteWithUrl(site);
          return sendJson(res, existed ? 200 : 201, {
            ok: true,
            site: withUrl,
            url: withUrl.url,
            slug: withUrl.slug,
            title: withUrl.title,
            files: site.files,
            fileCount: site.fileCount,
            note: `Live at ${withUrl.url}`,
          });
        }
        const siteZipMatch = pathname.match(/^\/api\/sites\/([^/]+)\/zip$/);
        if ((method === 'GET' || method === 'HEAD') && siteZipMatch) {
          const zip = hosting.createZip(siteZipMatch[1]);
          res.writeHead(200, {
            'Content-Type': 'application/zip',
            'Content-Length': zip.buffer.length,
            'Content-Disposition': `attachment; filename="${zip.filename}"`,
            'Cache-Control': 'no-store',
          });
          if (method === 'HEAD') return res.end();
          return res.end(zip.buffer);
        }
        const siteRedeployMatch = pathname.match(/^\/api\/sites\/([^/]+)\/redeploy$/);
        if (method === 'POST' && siteRedeployMatch) {
          const slug = siteRedeployMatch[1];
          const body = await readJsonBody(req, MAX_SITE_BODY_BYTES);
          let site;
          if ((Array.isArray(body.files) && body.files.length) || body.directory) {
            const existing = hosting.hasSite(slug) ? hosting.getSite(slug) : null;
            site = hosting.createSite({
              slug,
              title: body.title || existing?.title || slug,
              files: body.files,
              directory: body.directory,
              entry: body.entry,
              kind: body.kind || existing?.kind,
              genre: body.genre || existing?.genre,
              theme: body.theme || existing?.theme,
            });
          } else {
            site = hosting.touchSite(slug);
          }
          const withUrl = siteWithUrl(site);
          return sendJson(res, 200, { ok: true, site: withUrl, url: withUrl.url, slug: withUrl.slug });
        }
        const siteOneMatch = pathname.match(/^\/api\/sites\/([^/]+)$/);
        if (siteOneMatch) {
          const slug = siteOneMatch[1];
          if (method === 'GET') {
            const site = siteWithUrl(hosting.getSite(slug));
            return sendJson(res, 200, { ...site, site, files: hosting.listFiles(slug), url: site.url });
          }
          if (method === 'DELETE') {
            return sendJson(res, 200, hosting.deleteSite(slug));
          }
        }
        const automationsFile = config.automationsFile || path.resolve(config.workspaceRoot, 'data', 'automations.json');
        const automationStore = new AutomationStore(automationsFile);

        // ---- Generated files API ----
        if (method === 'GET' && pathname === '/api/files') {
          const files = listGeneratedFiles(generatedDir).map((f) => ({
            ...f,
            path: `generated/${f.name}`,
            url: `/api/files/${encodeURIComponent(f.name)}`,
            previewUrl: `/api/preview/generated/${encodeURIComponent(f.name)}`,
            type: path.extname(f.name).toLowerCase().replace(/^\./, ''),
          }));
          return sendJson(res, 200, { files });
        }

        // ---- Generated files metadata (ZIP entries etc.) ----
        const fileMetaMatch = pathname.match(/^\/api\/files\/([^/]+)\/meta$/);
        if (method === 'GET' && fileMetaMatch) {
          const name = fileMetaMatch[1];
          try {
            const abs = resolveGeneratedFile(generatedDir, name);
            const stat = fs.statSync(abs);
            const ext = path.extname(abs).toLowerCase();
            const meta = {
              name: path.basename(abs),
              size: stat.size,
              mtime: stat.mtime.toISOString(),
              type: ext.replace(/^\./, ''),
              contentType: PREVIEW_TYPES[ext] || 'application/octet-stream',
              previewUrl: `/api/preview/generated/${encodeURIComponent(path.basename(abs))}`,
              url: `/api/files/${encodeURIComponent(path.basename(abs))}`,
            };
            if (ext === '.zip') meta.entries = readZipEntries(abs) || [];
            return sendJson(res, 200, { meta });
          } catch (err) {
            if (err instanceof FileSandboxError) {
              return sendJson(res, /does not exist/i.test(err.message) ? 404 : 400, { error: err.message });
            }
            throw err;
          }
        }

        const fileMatch = pathname.match(/^\/api\/files\/(.+)$/);
        if (fileMatch && (method === 'GET' || method === 'HEAD' || method === 'DELETE')) {
          const name = fileMatch[1];
          if (method === 'DELETE') {
            try {
              const result = deleteGeneratedFile(generatedDir, name);
              return sendJson(res, 200, result);
            } catch (err) {
              if (err instanceof FileSandboxError) {
                const missing = /does not exist/i.test(err.message);
                return sendJson(res, missing ? 404 : 400, { error: err.message });
              }
              throw err;
            }
          }
          let abs;
          try {
            abs = resolveGeneratedFile(generatedDir, name);
          } catch (err) {
            if (err instanceof FileSandboxError) {
              const missing = /does not exist/i.test(err.message);
              return sendJson(res, missing ? 404 : 400, { error: err.message });
            }
            throw err;
          }
          const stat = fs.statSync(abs);
          const ext = path.extname(abs).toLowerCase();
          const typeMap = {
            ...MIME,
            '.zip': 'application/zip',
            '.pdf': 'application/pdf',
            '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            '.md': 'text/markdown; charset=utf-8',
            '.txt': 'text/plain; charset=utf-8',
            '.wav': 'audio/wav',
            '.mp3': 'audio/mpeg',
            '.jpg': 'image/jpeg',
            '.jpeg': 'image/jpeg',
            '.webp': 'image/webp',
          };
          const safeHeaderName = path.basename(abs).replace(/["\\\r\n]/g, '_');
          res.writeHead(200, {
            'Content-Type': typeMap[ext] || 'application/octet-stream',
            'Content-Length': stat.size,
            'Content-Disposition': `attachment; filename="${safeHeaderName}"`,
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
          });
          if (method === 'HEAD') return res.end();
          fs.createReadStream(abs).pipe(res);
          return;
        }

        // ---- Automations API ----
        if (method === 'GET' && pathname === '/api/automations') {
          return sendJson(res, 200, { automations: automationStore.list().map(formatAutomation) });
        }

        if (method === 'POST' && pathname === '/api/automations') {
          const body = await readJsonBody(req);
          try {
            const automation = automationStore.create({
              name: body.name,
              schedule: body.schedule,
              prompt: body.prompt,
              enabled: body.enabled !== false,
            });
            return sendJson(res, 201, { automation: formatAutomation(automation) });
          } catch (err) {
            return sendJson(res, 400, { error: err?.message || 'Invalid automation.' });
          }
        }

        const automationMatch = pathname.match(/^\/api\/automations\/([^/]+)$/);
        if (automationMatch) {
          const id = automationMatch[1];
          if (method === 'PATCH') {
            const body = await readJsonBody(req);
            try {
              const updated = automationStore.update(id, {
                name: body.name,
                schedule: body.schedule,
                prompt: body.prompt,
                enabled: body.enabled,
              });
              if (!updated) return sendJson(res, 404, { error: 'Automation not found.' });
              return sendJson(res, 200, { automation: formatAutomation(updated) });
            } catch (err) {
              return sendJson(res, 400, { error: err?.message || 'Invalid automation.' });
            }
          }
          if (method === 'DELETE') {
            const ok = automationStore.delete(id);
            if (!ok) return sendJson(res, 404, { error: 'Automation not found.' });
            return sendJson(res, 200, { ok: true });
          }
          if (method === 'GET') {
            const item = automationStore.get(id);
            if (!item) return sendJson(res, 404, { error: 'Automation not found.' });
            return sendJson(res, 200, { automation: formatAutomation(item) });
          }
        }

        const automationRunMatch = pathname.match(/^\/api\/automations\/([^/]+)\/run$/);
        if (method === 'POST' && automationRunMatch) {
          const id = automationRunMatch[1];
          if (!automationStore.get(id)) return sendJson(res, 404, { error: 'Automation not found.' });
          if (!agent) {
            return sendJson(res, 503, {
              error: config.providerError || 'AI provider is not configured. Add a key to .env and restart.',
            });
          }
          const resRun = await runAutomationNow({
            store: automationStore,
            config,
            runner: agent,
            id,
            logFile: config.automationLogFile || path.resolve(config.workspaceRoot, 'data', 'automation-runs.log'),
          });
          return sendJson(res, 200, {
            automation: formatAutomation(resRun.automation),
            status: resRun.status,
            result: resRun.result ?? null,
            error: resRun.error || null,
          });
        }

        // ---- Settings API (non-secret runtime settings) ----
        if (method === 'GET' && pathname === '/api/settings') {
          return sendJson(res, 200, { settings: publicSettings(config, { authEnabled: auth.enabled, version: PKG_VERSION }) });
        }

        if (method === 'PATCH' && pathname === '/api/settings') {
          const body = await readJsonBody(req);
          try {
            const patch = validateSettingsPatch(body);
            saveSettingsPatch(config, patch);
            return sendJson(res, 200, { ok: true, settings: publicSettings(config, { authEnabled: auth.enabled, version: PKG_VERSION }) });
          } catch (err) {
            return sendJson(res, 400, { error: err?.message || 'Invalid settings.' });
          }
        }

        // ---- Memory wiki API ----
        if (method === 'GET' && pathname === '/api/memory') {
          const memoryDir = config.memoryDir || path.resolve(config.workspaceRoot, 'memory');
          return sendJson(res, 200, { pages: listMemoryPages(memoryDir) });
        }

        if (method === 'POST' && pathname === '/api/memory') {
          const body = await readJsonBody(req);
          const memoryDir = config.memoryDir || path.resolve(config.workspaceRoot, 'memory');
          try {
            const page = writeMemoryPage(memoryDir, body.name, typeof body.content === 'string' ? body.content : '', { createOnly: true });
            return sendJson(res, 201, { ok: true, page });
          } catch (err) {
            if (err instanceof WikiError) return sendJson(res, err.statusCode, { error: err.message });
            throw err;
          }
        }

        const memoryMatch = pathname.match(/^\/api\/memory\/(.+)$/);
        if (memoryMatch) {
          const memoryDir = config.memoryDir || path.resolve(config.workspaceRoot, 'memory');
          try {
            if (method === 'GET') {
              return sendJson(res, 200, { page: readMemoryPage(memoryDir, memoryMatch[1]) });
            }
            if (method === 'PUT') {
              const body = await readJsonBody(req);
              const page = writeMemoryPage(memoryDir, memoryMatch[1], typeof body.content === 'string' ? body.content : '');
              return sendJson(res, 200, { ok: true, page });
            }
            if (method === 'DELETE') {
              return sendJson(res, 200, deleteMemoryPage(memoryDir, memoryMatch[1]));
            }
          } catch (err) {
            if (err instanceof WikiError) return sendJson(res, err.statusCode, { error: err.message });
            throw err;
          }
        }

        // ---- Skills API ----
        if (method === 'GET' && pathname === '/api/skills') {
          const skillsDir = config.skillsDir || path.resolve(config.workspaceRoot, 'skills');
          return sendJson(res, 200, { skills: listSkillCards(skillsDir) });
        }

        const skillMatch = pathname.match(/^\/api\/skills\/([^/]+)$/);
        if (method === 'GET' && skillMatch) {
          const skillsDir = config.skillsDir || path.resolve(config.workspaceRoot, 'skills');
          try {
            return sendJson(res, 200, { skill: readSkillFile(skillsDir, skillMatch[1]) });
          } catch (err) {
            if (err instanceof WikiError) return sendJson(res, err.statusCode, { error: err.message });
            throw err;
          }
        }

        // ---- Subagent jobs API (async runtime) ----
        const runtime = agent?.runtime || null;
        const jobsFileProfileStore = () =>
          new SubagentProfileStore(config.agentsFile || path.resolve(config.workspaceRoot, 'data', 'agents.json'));

        if (method === 'GET' && pathname === '/api/subagents/events') {
          const sse = startEventStream(res);
          subagentClients.add(sse);
          res.on('close', () => subagentClients.delete(sse));
          sse.send({ type: 'connected' });
          return;
        }

        if (method === 'GET' && pathname === '/api/subagents/jobs') {
          if (!runtime) return sendJson(res, 503, { error: 'Subagent runtime is not available.' });
          const status = url.searchParams.get('status') || null;
          return sendJson(res, 200, {
            jobs: runtime.listJobs({ status }),
            profiles: jobsFileProfileStore().list(),
          });
        }

        if (method === 'POST' && pathname === '/api/subagents/jobs') {
          if (!runtime) return sendJson(res, 503, { error: 'Subagent runtime is not available.' });
          const body = await readJsonBody(req);
          try {
            const briefs = Array.isArray(body.briefs) ? body.briefs : body.goal || body.task || body.message ? [body] : [];
            const jobs = runtime.spawnBriefs(briefs, {
              parentSessionId: body.sessionId || null,
              session: body.sessionId ? store.get(body.sessionId) : null,
            });
            return sendJson(res, 202, { ok: true, jobs });
          } catch (err) {
            return sendJson(res, 400, { error: err?.message || 'Invalid subagent brief.' });
          }
        }

        const subagentJobMatch = pathname.match(/^\/api\/subagents\/jobs\/([^/]+)$/);
        if (method === 'GET' && subagentJobMatch) {
          if (!runtime) return sendJson(res, 503, { error: 'Subagent runtime is not available.' });
          const job = runtime.readJob(subagentJobMatch[1]);
          if (!job) return sendJson(res, 404, { error: 'Subagent job not found.' });
          return sendJson(res, 200, { job });
        }

        const subagentStopMatch = pathname.match(/^\/api\/subagents\/jobs\/([^/]+)\/stop$/);
        if (method === 'POST' && subagentStopMatch) {
          if (!runtime) return sendJson(res, 503, { error: 'Subagent runtime is not available.' });
          try {
            const result = runtime.stopJob(subagentStopMatch[1]);
            return sendJson(res, 200, result);
          } catch (err) {
            return sendJson(res, 404, { error: err?.message || 'Subagent job not found.' });
          }
        }

        const subagentMessageMatch = pathname.match(/^\/api\/subagents\/jobs\/([^/]+)\/message$/);
        if (method === 'POST' && subagentMessageMatch) {
          if (!runtime) return sendJson(res, 503, { error: 'Subagent runtime is not available.' });
          const body = await readJsonBody(req);
          const jobId = subagentMessageMatch[1];
          const existing = runtime.get(jobId);
          if (!existing) return sendJson(res, 404, { error: 'Subagent job not found.' });
          const parentSession = existing.parentSessionId ? store.get(existing.parentSessionId) : null;
          try {
            const result = runtime.messageAgent(
              { ...body, target: jobId },
              {
                parentSessionId: existing.parentSessionId || body.sessionId || null,
                session: parentSession,
              }
            );
            return sendJson(res, 200, result);
          } catch (err) {
            return sendJson(res, 400, { error: err?.message || 'Invalid message.' });
          }
        }

        // ---- Subagent profiles API ----
        if (method === 'GET' && pathname === '/api/subagents') {
          const profileStore = new SubagentProfileStore(config.agentsFile || path.resolve(config.workspaceRoot, 'data', 'agents.json'));
          return sendJson(res, 200, { profiles: profileStore.list() });
        }

        if (method === 'POST' && pathname === '/api/subagents') {
          const body = await readJsonBody(req);
          const profileStore = new SubagentProfileStore(config.agentsFile || path.resolve(config.workspaceRoot, 'data', 'agents.json'));
          try {
            const profile = profileStore.create({
              name: body.name,
              description: body.description,
              systemPrompt: body.systemPrompt,
              allowedTools: Array.isArray(body.allowedTools)
                ? body.allowedTools
                : typeof body.allowedTools === 'string'
                  ? body.allowedTools.split(',').map((t) => t.trim()).filter(Boolean)
                  : [],
              deploy: Boolean(body.deploy),
            });
            return sendJson(res, 201, { ok: true, profile });
          } catch (err) {
            const status = /already exists/i.test(err?.message || '') ? 409 : 400;
            return sendJson(res, status, { error: err?.message || 'Invalid subagent profile.' });
          }
        }

        const subagentMatch = pathname.match(/^\/api\/subagents\/([^/]+)$/);
        if (method === 'DELETE' && subagentMatch) {
          const profileStore = new SubagentProfileStore(config.agentsFile || path.resolve(config.workspaceRoot, 'data', 'agents.json'));
          const ok = profileStore.delete(subagentMatch[1]);
          if (!ok) return sendJson(res, 404, { error: 'Subagent profile not found.' });
          return sendJson(res, 200, { ok: true });
        }

        // ---- Inline workspace preview API (safe, read-only, within workspace) ----
        const previewMatch = pathname.match(/^\/api\/preview\/(.+)$/);
        if (previewMatch && (method === 'GET' || method === 'HEAD')) {
          let rel;
          try {
            rel = previewMatch[1].split('/').map((seg) => decodeURIComponent(seg)).join('/');
          } catch {
            return sendJson(res, 400, { error: 'Invalid preview path.' });
          }
          let abs;
          try {
            abs = resolveSafePath(config.workspaceRoot, rel, { mustExist: true });
          } catch (err) {
            if (err instanceof PathSandboxError) {
              return sendJson(res, /does not exist/i.test(err.message) ? 404 : 400, { error: err.message });
            }
            throw err;
          }
          const relPosix = path.relative(path.resolve(config.workspaceRoot), abs).split(path.sep).join('/');
          if (
            !relPosix ||
            relPosix.split('/').some((seg) => seg.startsWith('.')) ||
            PREVIEW_BLOCKED_FILES.has(relPosix) ||
            PREVIEW_BLOCKED_PREFIXES.some((prefix) => relPosix === prefix || relPosix.startsWith(`${prefix}/`))
          ) {
            return sendJson(res, 403, { error: 'This file cannot be previewed.' });
          }
          const stat = fs.statSync(abs);
          if (!stat.isFile()) return sendJson(res, 404, { error: 'Not a file.' });
          return sendInlinePreview(req, res, abs, stat);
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

        const autoApproveMatch = pathname.match(/^\/api\/sessions\/([^/]+)\/auto-approve$/);
        if (method === 'POST' && autoApproveMatch) {
          const id = autoApproveMatch[1];
          const session = store.get(id);
          if (!session) return sendJson(res, 404, { error: 'Session not found.' });
          const body = await readJsonBody(req);
          session.autoApprove = Boolean(body.enabled);
          store.save(session);
          return sendJson(res, 200, { ok: true, sessionId: session.id, autoApprove: session.autoApprove });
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
          // Ephemeral hosts (Render free) can wipe stored sessions between restarts;
          // treat an unknown id as a fresh session instead of failing the chat with 404.
          if (sessionId && !store.get(sessionId)) sessionId = null;
          if (sessionId && store.get(sessionId).pending) {
            return sendJson(res, 409, { error: 'This session has a pending approval. Approve or deny it first.' });
          }
          if (!sessionId) sessionId = null;
          if (wantsEventStream(req, body)) {
            const sse = startEventStream(res);
            try {
              const result = await agent.run(sessionId, message, {
                onEvent: (event) => sse.send(event),
              });
              sse.send({ type: 'done', ...resultPayload(result) });
            } catch (err) {
              const status = err?.statusCode || (err instanceof ProviderError ? 502 : 500);
              console.error(`[sse] POST /api/chat: ${err?.message || 'Internal server error'}`);
              sse.send({ type: 'error', error: err?.message || 'Internal server error', status });
            } finally {
              sse.end();
            }
            return;
          }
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
          const approveAll = Boolean(body.approveAll);
          if (wantsEventStream(req, body)) {
            const sse = startEventStream(res);
            try {
              const result = await agent.resume(sessionId, {
                approvalId: session.pending.id,
                approved: Boolean(body.approved),
                approveAll,
                onEvent: (event) => sse.send(event),
              });
              sse.send({ type: 'done', ...resultPayload(result) });
            } catch (err) {
              const status = err?.statusCode || (err instanceof ProviderError ? 502 : 500);
              console.error(`[sse] POST /api/approve: ${err?.message || 'Internal server error'}`);
              sse.send({ type: 'error', error: err?.message || 'Internal server error', status });
            } finally {
              sse.end();
            }
            return;
          }
          const result = await agent.resume(sessionId, {
            approvalId: session.pending.id,
            approved: Boolean(body.approved),
            approveAll,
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
  let scheduler = null;
  if (agent && config.automationsEnabled !== false) {
    scheduler = createScheduler({ config, agent });
    scheduler.start();
  }
  const shutdown = () => {
    try {
      scheduler?.stop();
    } catch {
      /* ignore */
    }
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  server.listen(config.port, config.host, () => {
    const shownHost = config.host === '0.0.0.0' ? 'localhost' : config.host;
    console.log(`Max AI running at http://${shownHost}:${config.port}`);
    if (provider) console.log(`Provider: ${provider.provider} / ${provider.model}`);
    console.log(`Workspace: ${config.workspaceRoot}`);
    console.log(`Approval guard: ${config.autoApprove ? 'OFF (AUTO_APPROVE=1)' : 'ON'}`);
    if (scheduler) console.log(`Automations scheduler: ON (every ${Math.round(scheduler.intervalMs / 1000)}s)`);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`Failed to start server: ${err?.message || err}`);
    process.exit(1);
  });
}

export { PENDING };
