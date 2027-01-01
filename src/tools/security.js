// Authorized, scope-locked security-testing tools for Max AI.
// Every target must match SECURITY_ALLOWED_TARGETS and pass the SSRF guard.
import fs from 'node:fs';
import path from 'node:path';
import dns from 'node:dns';
import net from 'node:net';
import tls from 'node:tls';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { isPrivateHost } from './net-guard.js';

const execFileAsync = promisify(execFile);

export const SCOPE_ERROR = 'Out of scope — only authorized targets allowed';
export const NON_AUTHORIZED_SCOPE_ERROR =
  'Only basic recon/port scan allowed on non-authorized targets; exploitation/active testing requires authorized scope (SECURITY_ALLOWED_TARGETS)';
export const DEFAULT_ALLOWED_TARGETS = 'rozhost.in,*.rozhost.in';
export const BASIC_SECURITY_TOOLS = [
  'dns_lookup',
  'whois_lookup',
  'tls_info',
  'headers_check',
  'web_fingerprint',
  'port_scan',
];
export const AUTHORIZED_ONLY_SECURITY_TOOLS = ['dir_scan', 'input_probe'];
const UA = 'Mozilla/5.0 (X11; Linux x86_64) MaxAI-Security/1.0 (authorized testing)';

export function getAllowedTargets(env = process.env) {
  const raw = env && env.SECURITY_ALLOWED_TARGETS !== undefined
    ? String(env.SECURITY_ALLOWED_TARGETS)
    : DEFAULT_ALLOWED_TARGETS;
  const entries = raw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return entries.length ? entries : DEFAULT_ALLOWED_TARGETS.split(',');
}

function normalizeHostname(hostname) {
  return String(hostname || '').toLowerCase().replace(/\.$/, '').trim();
}

function parseTarget(target, defaultProtocol = 'https') {
  const raw = String(target ?? '').trim();
  if (!raw) throw new Error(SCOPE_ERROR);
  let url = null;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
    try {
      url = new URL(raw);
    } catch {
      throw new Error(SCOPE_ERROR);
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error(SCOPE_ERROR);
    if (url.username || url.password) throw new Error(SCOPE_ERROR);
  } else {
    // Bare host or host:port (avoid treating userinfo or paths as hostnames)
    if (/[@\s]/.test(raw)) throw new Error(SCOPE_ERROR);
    const hostPart = raw.split('/')[0];
    try {
      url = new URL(`${defaultProtocol}://${hostPart}`);
    } catch {
      throw new Error(SCOPE_ERROR);
    }
  }
  const hostname = normalizeHostname(url.hostname);
  if (!hostname || hostname.includes('..') || /[^a-z0-9.\-:\[\]]/.test(hostname)) {
    throw new Error(SCOPE_ERROR);
  }
  return { url, hostname };
}

function hostMatches(hostname, pattern) {
  const p = normalizeHostname(pattern);
  if (!p) return false;
  if (p.startsWith('*.')) {
    const suffix = p.slice(2);
    return hostname.endsWith(`.${suffix}`) && hostname.length > suffix.length + 1;
  }
  return hostname === p;
}

export function isTargetAllowed(target, env = process.env) {
  try {
    const { hostname } = parseTarget(target);
    if (isPrivateHost(hostname)) return false;
    const allowed = getAllowedTargets(env);
    return allowed.some((pattern) => hostMatches(hostname, pattern));
  } catch {
    return false;
  }
}

function allowedPatterns(env, allowedTargets) {
  return Array.isArray(allowedTargets) && allowedTargets.length
    ? allowedTargets.map((s) => String(s).trim().toLowerCase())
    : getAllowedTargets(env);
}

/**
 * Validate a URL/host for the AUTHORIZED scope (full toolkit incl. active tests).
 * Returns { hostname, host, url } or throws with the hard scope error.
 */
export function assertInScope(target, { env = process.env, allowedTargets = null } = {}) {
  let parsed;
  try {
    parsed = parseTarget(target);
  } catch {
    throw new Error(SCOPE_ERROR);
  }
  const { url, hostname } = parsed;
  if (isPrivateHost(hostname)) throw new Error(SCOPE_ERROR);
  // Reject any IP literal outright (allowlist is for domains/wildcards).
  if (net.isIP(hostname.replace(/^\[|\]$/g, ''))) throw new Error(SCOPE_ERROR);
  const allowed = allowedPatterns(env, allowedTargets);
  if (!allowed.some((pattern) => hostMatches(hostname, pattern))) {
    throw new Error(SCOPE_ERROR);
  }
  return { hostname, host: url.host, url };
}

/**
 * Validate a target for basic recon/port-scan tools: any public host is allowed,
 * while localhost/private/link-local addresses are always blocked.
 */
export function assertBasicScope(target, { env = process.env } = {}) {
  void env;
  let parsed;
  try {
    parsed = parseTarget(target);
  } catch {
    throw new Error(SCOPE_ERROR);
  }
  const { url, hostname } = parsed;
  if (isPrivateHost(hostname)) throw new Error(SCOPE_ERROR);
  return { hostname, host: url.host, url };
}

/**
 * Validate a target for authorized-only active tools (dir_scan/input_probe).
 * Private/localhost is always blocked; public non-authorized hosts get the clear policy message.
 */
export function assertAuthorizedScope(target, { env = process.env, allowedTargets = null } = {}) {
  let parsed;
  try {
    parsed = parseTarget(target);
  } catch {
    throw new Error(SCOPE_ERROR);
  }
  const { url, hostname } = parsed;
  if (isPrivateHost(hostname)) throw new Error(SCOPE_ERROR);
  if (net.isIP(hostname.replace(/^\[|\]$/g, ''))) throw new Error(SCOPE_ERROR);
  const allowed = allowedPatterns(env, allowedTargets);
  if (!allowed.some((pattern) => hostMatches(hostname, pattern))) {
    throw new Error(NON_AUTHORIZED_SCOPE_ERROR);
  }
  return { hostname, host: url.host, url };
}

export function assertForMode(target, mode = 'authorized', opts = {}) {
  if (mode === 'basic') return assertBasicScope(target, opts);
  if (mode === 'authorized-only') return assertAuthorizedScope(target, opts);
  return assertInScope(target, opts);
}

export function auditLog(config, entry = {}) {
  const root = config?.workspaceRoot || process.cwd();
  const file = path.join(root, 'data', 'security-audit.log');
  const line = {
    timestamp: new Date().toISOString(),
    tool: String(entry.tool || 'unknown'),
    target: String(entry.target ?? ''),
    summary: String(entry.summary ?? '').replace(/\s+/g, ' ').slice(0, 500),
  };
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, `${JSON.stringify(line)}\n`, 'utf8');
  } catch {
    /* audit log failure must not break the tool result */
  }
  return file;
}

async function audited(tool, target, config, fn) {
  try {
    const { result, summary } = await fn();
    auditLog(config, { tool, target, summary: summary || result });
    return result;
  } catch (err) {
    auditLog(config, { tool, target, summary: `error: ${err?.message || String(err)}` });
    throw err;
  }
}

function envFor(opts = {}) {
  return { ...process.env, ...(opts.env || {}) };
}

function urlFromTarget(target, opts = {}, defaultProtocol = 'https', mode = 'authorized') {
  const scope = assertForMode(target, mode, { env: envFor(opts) });
  const u = new URL(scope.url.href);
  if (!/^https?:\/\//i.test(String(target).trim())) u.protocol = defaultProtocol;
  return assertForMode(u.href, mode, { env: envFor(opts) }).url;
}

async function fetchInScope(urlObj, fetchImpl, init = {}, opts = {}, mode = 'authorized') {
  let current = assertForMode(urlObj.href, mode, { env: envFor(opts) }).url;
  for (let hop = 0; hop <= 3; hop++) {
    const res = await fetchImpl(current.href, { ...init, redirect: 'manual' });
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const loc = res.headers?.get?.('location');
      if (!loc) return res;
      if (hop === 3) throw new Error('Too many redirects.');
      current = assertForMode(new URL(loc, current).href, mode, { env: envFor(opts) }).url;
      continue;
    }
    return res;
  }
  throw new Error('Too many redirects.');
}

function readBodyLimited(res, max = 60000) {
  return res.text().then((t) => (t.length > max ? t.slice(0, max) : t));
}

// ---------- dns_lookup ----------
export async function dnsLookup(args = {}, opts = {}) {
  const target = String(args.target || args.domain || '').trim();
  return audited('dns_lookup', target, opts.config, async () => {
    const scope = assertBasicScope(target, { env: envFor(opts) });
    const host = scope.hostname;
    const dnsImpl = opts.dnsImpl || dns.promises;
    const requested = args.type || args.record_type;
    const types = requested
      ? [String(requested).toUpperCase()]
      : (Array.isArray(args.types) ? args.types.map((t) => String(t).toUpperCase()) : ['A', 'AAAA', 'MX', 'TXT', 'NS']);
    const supported = new Set(['A', 'AAAA', 'MX', 'TXT', 'NS']);
    for (const t of types) {
      if (!supported.has(t)) throw new Error(`Unsupported DNS record type: ${t}. Use A, AAAA, MX, TXT or NS.`);
    }
    const lines = [`DNS lookup: ${host}`];
    const summaryParts = [];
    for (const type of types) {
      let values = [];
      try {
        if (type === 'A') values = await dnsImpl.resolve4(host);
        else if (type === 'AAAA') values = await dnsImpl.resolve6(host);
        else if (type === 'MX') {
          const rows = await dnsImpl.resolveMx(host);
          values = rows.map((r) => `${r.exchange} (priority ${r.priority})`);
        } else if (type === 'TXT') {
          const rows = await dnsImpl.resolveTxt(host);
          values = rows.map((chunks) => (Array.isArray(chunks) ? chunks.join('') : String(chunks)));
        } else if (type === 'NS') values = await dnsImpl.resolveNs(host);
      } catch (err) {
        if (['ENODATA', 'ENOTFOUND', 'ENOTIMP', 'ESERVFAIL'].includes(err?.code)) values = [];
        else throw err;
      }
      lines.push(`${type}: ${values.length ? values.join(', ') : '(none)'}`);
      summaryParts.push(`${type}=${values.length}`);
    }
    const result = lines.join('\n');
    return { result, summary: `${host} ${summaryParts.join(' ')}` };
  });
}

// ---------- whois_lookup ----------
export async function whoisLookup(args = {}, opts = {}) {
  const target = String(args.target || args.domain || '').trim();
  return audited('whois_lookup', target, opts.config, async () => {
    const scope = assertBasicScope(target, { env: envFor(opts) });
    const host = scope.hostname;
    const run = opts.execFileImpl || execFileAsync;
    let text = '';
    let source = 'whois';
    try {
      const { stdout } = await run('whois', [host], { timeout: 10000, maxBuffer: 1024 * 1024 });
      text = String(stdout || '');
      if (!text.trim()) throw new Error('empty whois output');
    } catch {
      source = 'rdap';
      const fetchImpl = opts.fetchImpl || globalThis.fetch;
      const res = await fetchImpl(`https://rdap.org/domain/${encodeURIComponent(host)}`, {
        headers: { Accept: 'application/rdap+json, application/json', 'User-Agent': UA },
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw new Error(`WHOIS unavailable and RDAP returned HTTP ${res.status}`);
      const raw = await res.text();
      try {
        const j = JSON.parse(raw);
        const lines = [`RDAP lookup: ${host}`];
        if (j.ldhName) lines.push(`domain: ${j.ldhName}`);
        for (const e of j.events || []) lines.push(`${e.eventAction}: ${e.eventDate}`);
        for (const ns of j.nameservers || []) if (ns.ldhName) lines.push(`nameserver: ${ns.ldhName}`);
        for (const ent of j.entities || []) {
          const roles = (ent.roles || []).join(',');
          const v = (ent.vcardArray?.[1] || []).find((x) => x[0] === 'fn');
          if (v?.[3]) lines.push(`entity (${roles}): ${v[3]}`);
        }
        for (const s of j.status || []) lines.push(`status: ${s}`);
        text = lines.join('\n');
      } catch {
        text = raw.slice(0, 6000);
      }
    }
    const trimmed = text.trim().slice(0, 6000);
    const result = `WHOIS (${source}) for ${host}:\n${trimmed || '(no data)'}`;
    return { result, summary: `${host} via ${source}, ${trimmed.length} chars` };
  });
}

// ---------- tls_info ----------
function connectTls(host, port, options = {}, connectImpl = tls.connect) {
  return new Promise((resolve, reject) => {
    const socket = connectImpl({
      host,
      port,
      servername: net.isIP(host) ? undefined : host,
      rejectUnauthorized: false,
      timeout: options.timeoutMs || 5000,
      ...options,
    });
    let done = false;
    const finish = (err, data) => {
      if (done) return;
      done = true;
      try { socket.destroy(); } catch { /* ignore */ }
      if (err) reject(err);
      else resolve(data);
    };
    socket.once('secureConnect', () => {
      try {
        const cert = socket.getPeerCertificate(true) || {};
        finish(null, {
          protocol: socket.getProtocol?.() || null,
          cipher: socket.getCipher?.()?.name || null,
          cert,
        });
      } catch (err) {
        finish(err);
      }
    });
    socket.once('timeout', () => finish(new Error('TLS connection timed out')));
    socket.once('error', (err) => finish(err));
  });
}

function certSummary(cert) {
  const subject = cert.subject ? Object.entries(cert.subject).map(([k, v]) => `${k}=${v}`).join(', ') : '(unknown)';
  const issuer = cert.issuer ? Object.entries(cert.issuer).map(([k, v]) => `${k}=${v}`).join(', ') : '(unknown)';
  const san = String(cert.subjectaltname || '')
    .split(',')
    .map((s) => s.trim().replace(/^DNS:/, ''))
    .filter(Boolean);
  return { subject, issuer, san };
}

export async function tlsInfo(args = {}, opts = {}) {
  const target = String(args.target || args.host || '').trim();
  return audited('tls_info', target, opts.config, async () => {
    const scope = assertBasicScope(target, { env: envFor(opts) });
    const host = scope.hostname;
    const port = Math.min(Math.max(Number(args.port) || 443, 1), 65535);
    const connectImpl = opts.connectImpl || tls.connect;
    const main = await connectTls(host, port, { timeoutMs: 5000 }, connectImpl);
    const { subject, issuer, san } = certSummary(main.cert);
    const versions = [];
    for (const version of ['TLSv1.2', 'TLSv1.3']) {
      try {
        const probe = await connectTls(host, port, { timeoutMs: 4000, minVersion: version, maxVersion: version }, connectImpl);
        if (probe.protocol === version) versions.push(version);
      } catch {
        /* version not supported */
      }
    }
    const validFrom = main.cert.valid_from || '(unknown)';
    const validTo = main.cert.valid_to || '(unknown)';
    const lines = [
      `TLS info: ${host}:${port}`,
      `negotiated protocol: ${main.protocol || '(unknown)'}`,
      `cipher: ${main.cipher || '(unknown)'}`,
      `supported versions probed: ${versions.length ? versions.join(', ') : (main.protocol || '(unknown)')}`,
      `subject: ${subject}`,
      `issuer: ${issuer}`,
      `valid_from: ${validFrom}`,
      `valid_to: ${validTo}`,
      `SANs: ${san.length ? san.join(', ') : '(none)'}`,
    ];
    const result = lines.join('\n');
    return { result, summary: `${host}:${port} ${main.protocol || ''} ${main.cipher || ''} SANs=${san.length}` };
  });
}

// ---------- headers_check ----------
const SECURITY_HEADERS = [
  'strict-transport-security',
  'content-security-policy',
  'x-content-type-options',
  'x-frame-options',
  'referrer-policy',
  'permissions-policy',
];

export async function headersCheck(args = {}, opts = {}) {
  const target = String(args.target || args.url || '').trim();
  return audited('headers_check', target, opts.config, async () => {
    const url = urlFromTarget(target, opts, 'https', 'basic');
    const fetchImpl = opts.fetchImpl || globalThis.fetch;
    const res = await fetchInScope(url, fetchImpl, {
      method: 'GET',
      headers: { 'User-Agent': UA, Accept: '*/*' },
      signal: AbortSignal.timeout(opts.timeoutMs || 12000),
    }, opts, 'basic');
    const headers = {};
    res.headers?.forEach?.((value, key) => { headers[key.toLowerCase()] = value; });
    const missing = SECURITY_HEADERS.filter((h) => !(h in headers));
    const lines = [`HTTP headers: ${res.status} ${url.href}`];
    for (const [k, v] of Object.entries(headers).sort()) lines.push(`${k}: ${v}`);
    lines.push('', `missing security headers: ${missing.length ? missing.join(', ') : '(none)'}`);
    const result = lines.join('\n');
    return { result, summary: `${url.hostname} status=${res.status} missing=${missing.join(',') || 'none'}` };
  });
}

// ---------- port_scan ----------
export const COMMON_PORTS = [
  21, 22, 23, 25, 53, 80, 110, 111, 135, 139, 143, 443, 445, 465, 587,
  631, 993, 995, 1433, 1521, 1723, 2049, 2375, 3000, 3306, 3389, 4444,
  5000, 5432, 5900, 6379, 8000, 8080, 8081, 8443, 8888, 9000, 9200, 27017,
];

function parsePorts(input) {
  if (input === undefined || input === null || input === '') return COMMON_PORTS.slice(0, 50);
  let list;
  if (Array.isArray(input)) list = input;
  else list = String(input).split(',').map((s) => Number(s.trim()));
  const ports = [];
  for (const p of list) {
    const n = Number(p);
    if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error(`Invalid port: ${p}`);
    if (!ports.includes(n)) ports.push(n);
  }
  if (ports.length === 0) throw new Error('At least one port is required.');
  if (ports.length > 50) throw new Error('port_scan accepts at most 50 ports per call.');
  return ports;
}

function tcpProbe(host, port, timeoutMs) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    let settled = false;
    const done = (open) => {
      if (settled) return;
      settled = true;
      try { socket.destroy(); } catch { /* ignore */ }
      resolve(open);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

export async function portScan(args = {}, opts = {}) {
  const target = String(args.target || args.host || '').trim();
  return audited('port_scan', target, opts.config, async () => {
    const scope = assertBasicScope(target, { env: envFor(opts) });
    const host = scope.hostname;
    const ports = parsePorts(args.ports);
    const timeoutMs = Math.min(Math.max(Number(args.timeout) || 2000, 200), 5000);
    const concurrency = Math.min(Math.max(Number(args.concurrency) || 8, 1), 16);
    const probe = opts.probeImpl || ((h, p) => tcpProbe(h, p, timeoutMs));
    const open = [];
    let idx = 0;
    async function worker() {
      while (idx < ports.length) {
        const port = ports[idx++];
        const isOpen = await probe(host, port, timeoutMs);
        if (isOpen) open.push(port);
      }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, ports.length) }, worker));
    open.sort((a, b) => a - b);
    const lines = [
      `Port scan: ${host} (${ports.length} ports, timeout ${timeoutMs}ms)`,
      `open ports: ${open.length ? open.join(', ') : '(none)'}`,
    ];
    const result = lines.join('\n');
    return { result, summary: `${host} scanned=${ports.length} open=${open.join(',') || 'none'}` };
  });
}

// ---------- web_fingerprint ----------
const TECH_HINTS = [
  [/wp-content|wp-includes|\/wp-json/i, 'WordPress'],
  [/__next_data__|_next\/static/i, 'Next.js'],
  [/data-reactroot|react(?:-dom)?[.@-]/i, 'React'],
  [/ng-version|angular/i, 'Angular'],
  [/vue(?:\.js|\.min\.js|-router)|__vue__/i, 'Vue.js'],
  [/jquery(?:\.min)?\.js|jquery[-/]\d/i, 'jQuery'],
  [/bootstrap(?:\.min)?\.(?:css|js)/i, 'Bootstrap'],
  [/drupal/i, 'Drupal'],
  [/joomla/i, 'Joomla'],
  [/shopify/i, 'Shopify'],
  [/cloudflare|cf-ray/i, 'Cloudflare'],
  [/laravel_session|laravel/i, 'Laravel'],
  [/phpmyadmin/i, 'phpMyAdmin'],
  [/grafana/i, 'Grafana'],
  [/swagger-ui|openapi/i, 'Swagger/OpenAPI'],
];

export async function webFingerprint(args = {}, opts = {}) {
  const target = String(args.target || args.url || '').trim();
  return audited('web_fingerprint', target, opts.config, async () => {
    const url = urlFromTarget(target, opts, 'https', 'basic');
    const fetchImpl = opts.fetchImpl || globalThis.fetch;
    const res = await fetchInScope(url, fetchImpl, {
      method: 'GET',
      headers: { 'User-Agent': UA, Accept: 'text/html,*/*' },
      signal: AbortSignal.timeout(opts.timeoutMs || 12000),
    }, opts, 'basic');
    const html = await readBodyLimited(res);
    const headers = {};
    res.headers?.forEach?.((value, key) => { headers[key.toLowerCase()] = value; });
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim().slice(0, 200) : '(none)';
    const server = headers.server || '(unknown)';
    const powered = headers['x-powered-by'] || '(none)';
    const hints = new Set();
    if (/nginx/i.test(server)) hints.add('nginx');
    if (/apache/i.test(server)) hints.add('Apache');
    if (/cloudflare/i.test(server)) hints.add('Cloudflare');
    if (/microsoft-iis/i.test(server)) hints.add('IIS');
    if (/express/i.test(powered)) hints.add('Express');
    if (/php/i.test(powered)) hints.add('PHP');
    for (const [re, label] of TECH_HINTS) {
      if (re.test(html) || re.test(Object.entries(headers).map(([k, v]) => `${k}: ${v}`).join('\n'))) hints.add(label);
    }
    const robotsUrl = new URL('/robots.txt', url.origin);
    const sitemapUrl = new URL('/sitemap.xml', url.origin);
    let robots = '(unavailable)';
    let sitemap = '(unavailable)';
    try {
      const r = await fetchInScope(robotsUrl, fetchImpl, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(8000) }, opts, 'basic');
      robots = r.ok ? (await readBodyLimited(r, 1500)).trim() || '(empty)' : `HTTP ${r.status}`;
    } catch { /* ignore */ }
    try {
      const s = await fetchInScope(sitemapUrl, fetchImpl, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(8000) }, opts, 'basic');
      sitemap = s.ok ? (await readBodyLimited(s, 1500)).trim() || '(empty)' : `HTTP ${s.status}`;
    } catch { /* ignore */ }
    const lines = [
      `Web fingerprint: ${url.href}`,
      `status: ${res.status}`,
      `title: ${title}`,
      `server: ${server}`,
      `x-powered-by: ${powered}`,
      `tech hints: ${hints.size ? [...hints].join(', ') : '(none detected)'}`,
      '',
      `robots.txt: ${robots}`,
      '',
      `sitemap.xml: ${sitemap}`,
    ];
    const result = lines.join('\n');
    return { result, summary: `${url.hostname} status=${res.status} title=${title} tech=${[...hints].join(',') || 'none'}` };
  });
}

// ---------- dir_scan ----------
export const DIR_WORDLIST = [
  '/admin', '/admin/login', '/login', '/logout', '/register', '/signup', '/dashboard',
  '/api', '/api/v1', '/api/v2', '/api/docs', '/swagger', '/swagger.json', '/openapi.json',
  '/robots.txt', '/sitemap.xml', '/.well-known/security.txt', '/.env', '/.git/HEAD',
  '/.htaccess', '/backup', '/backup.zip', '/config', '/config.json', '/console', '/debug',
  '/docs', '/favicon.ico', '/health', '/healthz', '/status', '/metrics', '/info', '/phpinfo.php',
  '/server-status', '/uploads', '/files', '/images', '/static', '/assets', '/test', '/dev',
  '/old', '/tmp', '/logs', '/graphql', '/graphiql', '/wp-login.php', '/wp-admin', '/actuator',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function dirScan(args = {}, opts = {}) {
  const target = String(args.target || args.url || '').trim();
  return audited('dir_scan', target, opts.config, async () => {
    const base = urlFromTarget(target, opts, 'https', 'authorized-only');
    const fetchImpl = opts.fetchImpl || globalThis.fetch;
    const delayMs = opts.delayMs !== undefined ? Math.max(0, Number(opts.delayMs)) : 100;
    const concurrency = Math.min(Math.max(Number(args.concurrency) || 2, 1), 4);
    const paths = DIR_WORDLIST.slice(0, 50);
    const hits = [];
    let idx = 0;
    async function worker() {
      while (idx < paths.length) {
        const p = paths[idx++];
        const u = new URL(p, base.origin);
        try {
          const res = await fetchInScope(u, fetchImpl, {
            method: 'GET',
            headers: { 'User-Agent': UA, Accept: '*/*' },
            signal: AbortSignal.timeout(opts.timeoutMs || 8000),
          }, opts, 'authorized-only');
          if ([200, 204, 301, 302, 307, 308, 401, 403].includes(res.status)) {
            const len = res.headers?.get?.('content-length') || '';
            hits.push(`${res.status} ${p}${len ? ` (${len} bytes)` : ''}`);
          }
          try { await res.body?.cancel?.(); } catch { /* ignore */ }
        } catch { /* individual path errors are skipped */ }
        if (delayMs > 0) await sleep(delayMs);
      }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, paths.length) }, worker));
    hits.sort();
    const lines = [
      `Directory scan: ${base.origin} (${paths.length} paths, rate-limited ${delayMs}ms)`,
      hits.length ? `interesting paths (${hits.length}):\n${hits.join('\n')}` : 'interesting paths: (none)',
    ];
    const result = lines.join('\n');
    return { result, summary: `${base.hostname} paths=${paths.length} hits=${hits.length}` };
  });
}

// ---------- input_probe ----------
// Non-destructive, detection-only payload set. No destructive SQL or real exploitation.
export const SAFE_PAYLOADS = [
  { type: 'sqli-error', value: "'" },
  { type: 'sqli-error', value: '"' },
  { type: 'sqli-error', value: "')" },
  { type: 'sqli-boolean', value: "' OR '1'='1" },
  { type: 'sqli-time', value: "' AND SLEEP(2)-- " },
  { type: 'sqli-time', value: "'; WAITFOR DELAY '0:0:2'--" },
  { type: 'xss', value: '<maxai-xss-probe>' },
  { type: 'xss', value: '"><svg/onload=alert(1)>' },
];

const SQL_ERROR_RE = /(you have an error in your sql syntax|mysql_fetch|warning:\s*mysql|pg_query|postgresql.*error|sqlite.*error|ora-\d{5}|unclosed quotation mark|quoted string not properly terminated|syntax error at or near)/i;

function buildProbeRequest(baseUrl, param, value, method) {
  const u = new URL(baseUrl.href);
  let body;
  if (method === 'POST') {
    const params = new URLSearchParams();
    params.set(param, value);
    body = params.toString();
  } else {
    u.searchParams.set(param, value);
  }
  return { url: u, body };
}

export async function inputProbe(args = {}, opts = {}) {
  const target = String(args.url || args.target || '').trim();
  return audited('input_probe', target, opts.config, async () => {
    const base = urlFromTarget(target, opts, 'https', 'authorized-only');
    const param = String(args.parameter || args.param || '').trim();
    if (!param) throw new Error('parameter is required.');
    const method = String(args.method || 'GET').toUpperCase();
    if (!['GET', 'POST'].includes(method)) throw new Error('method must be GET or POST.');
    const fetchImpl = opts.fetchImpl || globalThis.fetch;
    const timeoutMs = opts.timeoutMs || 12000;
    const delayThreshold = Number(args.delay_threshold_ms) || 1500;

    const send = async (value) => {
      const { url, body } = buildProbeRequest(base, param, value, method);
      const started = Date.now();
      const res = await fetchInScope(url, fetchImpl, {
        method,
        headers: {
          'User-Agent': UA,
          Accept: 'text/html,application/json,*/*',
          ...(method === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
        },
        body,
        signal: AbortSignal.timeout(timeoutMs),
      }, opts, 'authorized-only');
      const text = await readBodyLimited(res, 50000);
      return { status: res.status, text, ms: Date.now() - started };
    };

    const baseline = await send('maxai_probe_baseline');
    const findings = [];
    for (const payload of SAFE_PAYLOADS) {
      const res = await send(payload.value);
      if (SQL_ERROR_RE.test(res.text)) {
        findings.push({ type: 'sqli-error', payload: payload.value, status: res.status, evidence: 'SQL error signature in response', ms: res.ms });
      }
      if (payload.type === 'sqli-time' && res.ms - baseline.ms >= delayThreshold) {
        findings.push({ type: 'sqli-time', payload: payload.value, status: res.status, evidence: `response delayed by ${res.ms - baseline.ms}ms`, ms: res.ms });
      }
      if (payload.type === 'xss' && res.text.includes(payload.value)) {
        findings.push({ type: 'xss', payload: payload.value, status: res.status, evidence: 'payload reflected verbatim (unescaped)', ms: res.ms });
      }
    }
    const lines = [
      `Input probe (non-destructive detection only): ${base.href}`,
      `parameter: ${param} | method: ${method} | baseline: ${baseline.ms}ms (HTTP ${baseline.status})`,
      `payloads tested: ${SAFE_PAYLOADS.length}`,
    ];
    if (findings.length) {
      lines.push(`potential findings (${findings.length}):`);
      for (const f of findings) {
        lines.push(`- [${f.type}] payload=${JSON.stringify(f.payload)} HTTP ${f.status} — ${f.evidence}`);
      }
      lines.push('Note: evidence only — manual verification and authorization required before any further testing.');
    } else {
      lines.push('result: no clear SQLi/XSS evidence detected with the safe payload set.');
    }
    const result = lines.join('\n');
    return { result, summary: `${base.hostname} param=${param} method=${method} findings=${findings.length}` };
  });
}
