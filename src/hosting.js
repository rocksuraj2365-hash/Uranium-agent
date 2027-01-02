// Built-in static/SPA hosting for Max AI.
// Sites live under <workspace>/sites/<slug>/ with metadata in data/sites.json.
// Public serving is read-only and unauthenticated; writes go through the API/tools.
import fs from 'node:fs';
import path from 'node:path';
import { createZip } from './tools/zip.js';
import { resolveSafePath } from './tools/sandbox.js';

export const MAX_SITE_BYTES = 25 * 1024 * 1024;
export const MAX_SITE_FILES = 4000;
export const DEFAULT_PUBLIC_BASE = 'https://max-ai-z6f6.onrender.com';

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,46}[a-z0-9]$/;

export class HostingError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'HostingError';
    this.statusCode = statusCode;
  }
}

export const SITE_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.cjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.bmp': 'image/bmp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.eot': 'application/vnd.ms-fontobject',
  '.wasm': 'application/wasm',
  '.pdf': 'application/pdf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.zip': 'application/zip',
};

const SKIP_DIRS = new Set(['node_modules', '.git', '.cache']);
const BLOCKED_NAMES = new Set([
  '.env',
  '.npmrc',
  '.netrc',
  '.git-credentials',
  'id_rsa',
  'id_ed25519',
  'credentials.json',
  'secrets.json',
]);
const BLOCKED_EXT = new Set(['.pem', '.key', '.p12', '.pfx', '.keystore']);

export function validateSlug(slug) {
  const value = String(slug ?? '').trim();
  if (!SLUG_RE.test(value)) {
    throw new HostingError('Invalid slug: use 2-48 lowercase letters, numbers and hyphens (no leading/trailing hyphen).');
  }
  return value;
}

export function slugifyTitle(title) {
  const base = String(title || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-+/g, '-')
    .slice(0, 48)
    .replace(/-+$/g, '');
  if (base.length >= 2) return base;
  return `site-${Date.now().toString(36)}`;
}

export function isBlockedPath(relPath) {
  const parts = String(relPath || '').split('/').filter(Boolean);
  if (!parts.length) return true;
  if (parts.some((p) => p === '.git' || p === 'node_modules')) return true;
  const name = parts[parts.length - 1].toLowerCase();
  if (name === '.env' || name.startsWith('.env.')) return true;
  if (BLOCKED_NAMES.has(name)) return true;
  const ext = path.extname(name);
  if (BLOCKED_EXT.has(ext)) return true;
  return false;
}

/** Normalize and validate a site-relative file path. Returns posix path without leading slash. */
export function normalizeSitePath(input) {
  let raw = String(input ?? '').replace(/\\/g, '/').trim();
  if (!raw) throw new HostingError('File path is required.');
  if (raw.includes('\0')) throw new HostingError('Invalid file path.');
  if (raw.startsWith('/') || /^[a-zA-Z]:\//.test(raw)) throw new HostingError('Absolute paths are not allowed.');
  raw = raw.replace(/^\.\//, '');
  if (!raw || raw.length > 400) throw new HostingError('Invalid file path.');
  const parts = raw.split('/');
  for (const part of parts) {
    if (!part || part === '.' || part === '..') throw new HostingError(`Invalid file path: ${input}`);
  }
  const normalized = parts.join('/');
  if (isBlockedPath(normalized)) {
    throw new HostingError(`Refusing to publish secret or blocked file: ${normalized}`);
  }
  return normalized;
}

function decodeFileContent(content, relPath) {
  if (content === undefined || content === null) return Buffer.alloc(0);
  if (Buffer.isBuffer(content)) return content;
  if (typeof content === 'object') {
    if (typeof content.base64 === 'string') {
      const b64 = content.base64.replace(/^data:[^;]+;base64,/, '');
      return Buffer.from(b64, 'base64');
    }
    if (typeof content.content === 'string') return Buffer.from(content.content, 'utf8');
    throw new HostingError(`Unsupported content for ${relPath}: expected text or {base64}.`);
  }
  return Buffer.from(String(content), 'utf8');
}

function walkDirectory(dirAbs, baseAbs, out, { skipBlocked = true } = {}) {
  const stack = [dirAbs];
  while (stack.length && out.length <= MAX_SITE_FILES) {
    const dir = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const abs = path.join(dir, entry.name);
      const rel = path.relative(baseAbs, abs).split(path.sep).join('/');
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        stack.push(abs);
      } else if (entry.isFile()) {
        if (skipBlocked && isBlockedPath(rel)) continue;
        out.push({ abs, rel });
        if (out.length > MAX_SITE_FILES) break;
      }
    }
  }
}

function normalizeTitle(title, slug) {
  const clean = String(title ?? '').trim().replace(/\s+/g, ' ').slice(0, 120);
  return clean || slug || 'Untitled site';
}

function detectEntry(files) {
  const paths = files.map((f) => f.path);
  if (paths.includes('index.html')) return 'index.html';
  const html = paths.find((p) => p.toLowerCase().endsWith('.html'));
  return html || paths[0] || 'index.html';
}

function formatMeta(meta) {
  const out = {
    slug: meta.slug,
    title: meta.title,
    createdAt: meta.createdAt,
    updatedAt: meta.updatedAt,
    entry: meta.entry,
    size: meta.size,
    fileCount: meta.fileCount,
  };
  if (meta.kind) out.kind = String(meta.kind);
  if (meta.genre) out.genre = String(meta.genre);
  if (meta.theme) out.theme = String(meta.theme);
  return out;
}

export function resolvePublicBase(env = {}, requestOrigin = '') {
  const configured = String(env.PUBLIC_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  const origin = String(requestOrigin || '').trim().replace(/\/+$/, '');
  return origin || DEFAULT_PUBLIC_BASE;
}

export class HostingStore {
  constructor({ workspaceRoot, sitesDir, dataFile, env = process.env, fetchImpl = globalThis.fetch } = {}) {
    if (!workspaceRoot) throw new Error('HostingStore requires workspaceRoot.');
    this.workspaceRoot = path.resolve(workspaceRoot);
    this.sitesDir = path.resolve(sitesDir || path.join(this.workspaceRoot, 'sites'));
    this.dataFile = path.resolve(dataFile || path.join(this.workspaceRoot, 'data', 'sites.json'));
    this.env = env || {};
    this.fetchImpl = fetchImpl;
    this.sites = new Map();
    this.loadedMtimeMs = -1;
    this.loadedSize = -1;
    this._loading = false;
    this.load();
  }

  load() {
    this._loading = true;
    try {
      this.sites = new Map();
      let mtimeMs = -1;
      let size = -1;
      try {
        const stat = fs.statSync(this.dataFile);
        mtimeMs = stat.mtimeMs;
        size = stat.size;
        const parsed = JSON.parse(fs.readFileSync(this.dataFile, 'utf8'));
        const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.sites) ? parsed.sites : [];
        for (const item of list) {
          if (!item || typeof item.slug !== 'string') continue;
          try {
            const slug = validateSlug(item.slug);
            this.sites.set(slug, formatMeta({ ...item, slug }));
          } catch {
            /* ignore invalid metadata rows */
          }
        }
      } catch {
        this.sites = new Map();
      }
      this.loadedMtimeMs = mtimeMs;
      this.loadedSize = size;
    } finally {
      this._loading = false;
    }
    return this._list();
  }

  /** Reload metadata when another store instance (API vs agent tool) changed data/sites.json. */
  sync() {
    if (this._loading) return;
    let stat = null;
    try {
      stat = fs.statSync(this.dataFile);
    } catch {
      stat = null;
    }
    if (!stat) {
      if (this.sites.size > 0 || this.loadedMtimeMs !== -1) {
        this.sites = new Map();
        this.loadedMtimeMs = -1;
        this.loadedSize = -1;
      }
      return;
    }
    if (stat.mtimeMs !== this.loadedMtimeMs || stat.size !== this.loadedSize) {
      this.load();
    }
  }

  _list() {
    return [...this.sites.values()]
      .map(formatMeta)
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)) || a.slug.localeCompare(b.slug));
  }

  save() {
    fs.mkdirSync(path.dirname(this.dataFile), { recursive: true });
    const tmp = `${this.dataFile}.tmp-${process.pid}`;
    const payload = { sites: this._list() };
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2));
    fs.renameSync(tmp, this.dataFile);
    try {
      const stat = fs.statSync(this.dataFile);
      this.loadedMtimeMs = stat.mtimeMs;
      this.loadedSize = stat.size;
    } catch {
      /* ignore */
    }
  }

  listSites() {
    this.sync();
    return this._list();
  }

  hasSite(slug) {
    const s = validateSlug(slug);
    this.sync();
    return this.sites.has(s);
  }

  getSite(slug) {
    const s = validateSlug(slug);
    this.sync();
    const meta = this.sites.get(s);
    if (!meta) throw new HostingError(`Site "${s}" not found.`, 404);
    return formatMeta(meta);
  }

  siteDir(slug) {
    const s = validateSlug(slug);
    const dir = path.resolve(this.sitesDir, s);
    if (dir !== path.join(this.sitesDir, s)) throw new HostingError('Invalid site path.');
    return dir;
  }

  uniqueSlug(title) {
    this.sync();
    const base = slugifyTitle(title);
    let candidate = base;
    for (let i = 2; this.sites.has(candidate) && i < 1000; i++) {
      const suffix = `-${i}`;
      candidate = `${base.slice(0, 48 - suffix.length)}${suffix}`;
    }
    return candidate;
  }

  /** Collect files from either a files array or a workspace directory. */
  collectInput({ files, directory } = {}) {
    const collected = [];
    if (Array.isArray(files) && files.length > 0) {
      for (const file of files) {
        if (!file || typeof file !== 'object') throw new HostingError('Each file must be {path, content}.');
        const rel = normalizeSitePath(file.path);
        const data = decodeFileContent(file.content, rel);
        collected.push({ path: rel, data });
      }
    } else if (directory) {
      const absDir = resolveSafePath(this.workspaceRoot, String(directory), { mustExist: true });
      if (!fs.statSync(absDir).isDirectory()) throw new HostingError(`Directory "${directory}" is not a folder.`);
      const found = [];
      walkDirectory(absDir, absDir, found);
      if (found.length > MAX_SITE_FILES) throw new HostingError(`Too many files (max ${MAX_SITE_FILES}).`, 413);
      for (const f of found) {
        const rel = normalizeSitePath(f.rel);
        collected.push({ path: rel, data: fs.readFileSync(f.abs) });
      }
    } else {
      throw new HostingError('Provide files[] or a workspace directory to publish.');
    }
    if (!collected.length) throw new HostingError('No publishable files found.');

    const seen = new Set();
    let total = 0;
    for (const f of collected) {
      if (seen.has(f.path)) throw new HostingError(`Duplicate file path: ${f.path}`);
      seen.add(f.path);
      total += f.data.length;
      if (total > MAX_SITE_BYTES) {
        throw new HostingError(`Site is too large: max ${Math.round(MAX_SITE_BYTES / (1024 * 1024))}MB total.`, 413);
      }
    }
    if (collected.length > MAX_SITE_FILES) {
      throw new HostingError(`Too many files (max ${MAX_SITE_FILES}).`, 413);
    }
    return collected;
  }

  createSite({ slug, title, files, directory, entry, kind, genre, theme } = {}) {
    this.sync();
    const s = slug ? validateSlug(slug) : this.uniqueSlug(title || 'site');
    const collected = this.collectInput({ files, directory });
    const existing = this.sites.get(s);
    const now = new Date().toISOString();
    const totalSize = collected.reduce((n, f) => n + f.data.length, 0);
    const chosenEntry = entry
      ? normalizeSitePath(entry)
      : detectEntry(collected.map((f) => ({ path: f.path })));
    if (!collected.some((f) => f.path === chosenEntry)) {
      throw new HostingError(`Entry file "${chosenEntry}" is not in the published files.`);
    }

    const dir = this.siteDir(s);
    const staging = `${dir}.staging-${process.pid}-${Date.now()}`;
    try {
      fs.rmSync(staging, { recursive: true, force: true });
      fs.mkdirSync(staging, { recursive: true });
      for (const f of collected) {
        const abs = path.resolve(staging, f.path);
        const rel = path.relative(staging, abs);
        if (rel.startsWith('..') || path.isAbsolute(rel)) throw new HostingError('Invalid file path.');
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, f.data);
      }
      fs.mkdirSync(this.sitesDir, { recursive: true });
      fs.rmSync(dir, { recursive: true, force: true });
      fs.renameSync(staging, dir);
    } catch (err) {
      try { fs.rmSync(staging, { recursive: true, force: true }); } catch { /* ignore */ }
      throw err;
    }

    const meta = {
      slug: s,
      title: normalizeTitle(title, s),
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      entry: chosenEntry,
      size: totalSize,
      fileCount: collected.length,
    };
    const nextKind = kind ?? existing?.kind;
    const nextGenre = genre ?? existing?.genre;
    const nextTheme = theme ?? existing?.theme;
    if (nextKind) meta.kind = String(nextKind);
    if (nextGenre) meta.genre = String(nextGenre);
    if (nextTheme) meta.theme = String(nextTheme);
    this.sites.set(s, meta);
    this.save();
    this.queueGitHubSync(s, 'push');
    return { ...formatMeta(meta), files: collected.map((f) => ({ path: f.path, size: f.data.length })) };
  }

  deleteSite(slug) {
    const s = validateSlug(slug);
    this.sync();
    if (!this.sites.has(s)) throw new HostingError(`Site "${s}" not found.`, 404);
    fs.rmSync(this.siteDir(s), { recursive: true, force: true });
    this.sites.delete(s);
    this.save();
    this.queueGitHubSync(s, 'delete');
    return { ok: true, slug: s };
  }

  touchSite(slug) {
    const s = validateSlug(slug);
    this.sync();
    const meta = this.sites.get(s);
    if (!meta) throw new HostingError(`Site "${s}" not found.`, 404);
    meta.updatedAt = new Date().toISOString();
    this.sites.set(s, meta);
    this.save();
    this.queueGitHubSync(s, 'push');
    return formatMeta(meta);
  }

  listFiles(slug) {
    this.sync();
    const dir = this.siteDir(slug);
    if (!fs.existsSync(dir)) return [];
    const found = [];
    walkDirectory(dir, dir, found, { skipBlocked: false });
    return found
      .map((f) => {
        let size = 0;
        try { size = fs.statSync(f.abs).size; } catch { /* ignore */ }
        return { path: f.rel, size };
      })
      .sort((a, b) => a.path.localeCompare(b.path));
  }

  /** Resolve a public request path to a file on disk with SPA fallback. */
  resolveRequest(slug, requestPath = '') {
    const s = validateSlug(slug);
    this.sync();
    if (!this.sites.has(s)) throw new HostingError('Site not found.', 404);
    const dir = this.siteDir(s);
    let rel = String(requestPath ?? '').replace(/\\/g, '/');
    if (rel.includes('\0')) throw new HostingError('Invalid path.', 400);
    if (rel.startsWith('/')) rel = rel.slice(1);
    const parts = rel.split('/').filter((p) => p !== '');
    if (parts.some((p) => p === '..' || p === '.')) throw new HostingError('Invalid path.', 403);
    for (const part of parts) {
      if (isBlockedPath(part)) throw new HostingError('Forbidden.', 403);
    }
    const tryFile = (candidateRel) => {
      const abs = path.resolve(dir, candidateRel);
      const within = path.relative(dir, abs);
      if (within.startsWith('..') || path.isAbsolute(within)) return null;
      try {
        const stat = fs.statSync(abs);
        if (stat.isFile()) return { abs, stat };
      } catch { /* missing */ }
      return null;
    };

    if (parts.length === 0) {
      const index = tryFile('index.html');
      if (index) return { ...index, contentType: SITE_MIME['.html'], spa: false };
      throw new HostingError('Site not found.', 404);
    }

    const relPath = parts.join('/');
    const direct = tryFile(relPath);
    if (direct) {
      const ext = path.extname(direct.abs).toLowerCase();
      return { ...direct, contentType: SITE_MIME[ext] || 'application/octet-stream', spa: false };
    }
    // Directory index (e.g. /about -> /about/index.html).
    const dirIndex = tryFile(`${relPath}/index.html`);
    if (dirIndex) return { ...dirIndex, contentType: SITE_MIME['.html'], spa: false };

    const ext = path.extname(relPath);
    const acceptsHtml = parts[parts.length - 1].indexOf('.') === -1 || ext === '';
    if (acceptsHtml) {
      const fallback = tryFile('index.html');
      if (fallback) return { ...fallback, contentType: SITE_MIME['.html'], spa: true };
    }
    throw new HostingError('Not found.', 404);
  }

  createZip(slug) {
    const s = validateSlug(slug);
    const meta = this.getSite(s);
    const files = this.listFiles(s).map((f) => ({
      name: f.path,
      data: fs.readFileSync(path.resolve(this.siteDir(s), f.path)),
    }));
    return { buffer: createZip(files), filename: `${meta.slug}.zip`, count: files.length };
  }

  /** Optional best-effort GitHub persistence. Never blocks or fails the request. */
  queueGitHubSync(slug, action) {
    const repo = String(this.env.HOSTING_REPO || '').trim();
    const token = String(this.env.GITHUB_TOKEN || '').trim();
    if (!repo || !token || !/^[\w.-]+\/[\w.-]+$/.test(repo)) return;
    const fetchImpl = this.fetchImpl;
    const run = async () => {
      if (action === 'delete') {
        await githubDeleteTree(fetchImpl, repo, token, `sites/${slug}`);
        return;
      }
      const dir = this.siteDir(slug);
      const found = [];
      if (fs.existsSync(dir)) walkDirectory(dir, dir, found, { skipBlocked: true });
      await githubDeleteTree(fetchImpl, repo, token, `sites/${slug}`);
      for (const f of found) {
        const data = fs.readFileSync(f.abs).toString('base64');
        const apiPath = `sites/${slug}/${f.rel}`.split('/').map(encodeURIComponent).join('/');
        const res = await fetchImpl(`https://api.github.com/repos/${repo}/contents/${apiPath}`, {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'Content-Type': 'application/json',
            'User-Agent': 'max-ai-hosting',
          },
          body: JSON.stringify({ message: `hosting: publish ${slug}`, content: data }),
        });
        if (!res.ok) break;
      }
    };
    Promise.resolve().then(run).catch(() => {});
  }
}

async function githubDeleteTree(fetchImpl, repo, token, apiDir) {
  if (!fetchImpl) return;
  const url = `https://api.github.com/repos/${repo}/contents/${apiDir.split('/').map(encodeURIComponent).join('/')}`;
  let res;
  try {
    res = await fetchImpl(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'max-ai-hosting',
      },
    });
  } catch {
    return;
  }
  if (!res.ok) return;
  let data;
  try { data = await res.json(); } catch { return; }
  if (!Array.isArray(data)) {
    if (data && data.type === 'file' && data.sha) {
      await fetchImpl(`https://api.github.com/repos/${repo}/contents/${apiDir.split('/').map(encodeURIComponent).join('/')}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
          'User-Agent': 'max-ai-hosting',
        },
        body: JSON.stringify({ message: `hosting: remove ${apiDir}`, sha: data.sha }),
      }).catch(() => {});
    }
    return;
  }
  for (const item of data) {
    if (item.type === 'dir') await githubDeleteTree(fetchImpl, repo, token, item.path);
    else if (item.type === 'file' && item.sha) {
      await fetchImpl(`https://api.github.com/repos/${repo}/contents/${item.path.split('/').map(encodeURIComponent).join('/')}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
          'User-Agent': 'max-ai-hosting',
        },
        body: JSON.stringify({ message: `hosting: remove ${item.path}`, sha: item.sha }),
      }).catch(() => {});
    }
  }
}

export function createHostingStore(config) {
  return new HostingStore({
    workspaceRoot: config.workspaceRoot,
    sitesDir: config.sitesDir,
    dataFile: config.sitesFile,
    env: config.env || process.env,
  });
}
