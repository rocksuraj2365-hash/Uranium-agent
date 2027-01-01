// Memory wiki + skills browsing helpers for the dashboard API.
import fs from 'node:fs';
import path from 'node:path';

const SEGMENT_RE = /^[a-z0-9][a-z0-9._-]{0,79}$/i;
const SKILL_NAME_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
const MAX_MEMORY_BYTES = 512 * 1024;

export class WikiError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'WikiError';
    this.statusCode = statusCode;
  }
}

/** Normalize a memory page name (e.g. "profile", "topics/notes.md") into a safe relative .md path. */
export function normalizeMemoryName(input) {
  let raw = String(input ?? '').trim();
  if (!raw) throw new WikiError('Memory page name is required.');
  if (raw.includes('\0') || raw.includes('\\')) throw new WikiError('Invalid memory page name.');
  raw = raw.replace(/^\/+|\/+$/g, '');
  if (!raw) throw new WikiError('Memory page name is required.');
  if (raw.split('/').some((seg) => !seg || seg === '.' || seg === '..' || !SEGMENT_RE.test(seg))) {
    throw new WikiError('Invalid memory page name. Use letters, numbers, "-", "_", "." and optional folders.');
  }
  if (!raw.toLowerCase().endsWith('.md')) raw += '.md';
  if (raw.length > 160) throw new WikiError('Memory page name is too long.');
  return raw;
}

export function resolveMemoryPath(memoryDir, input) {
  const name = normalizeMemoryName(input);
  const root = path.resolve(memoryDir);
  const abs = path.resolve(root, name);
  const rel = path.relative(root, abs);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new WikiError('Invalid memory page name.');
  return { name: rel.split(path.sep).join('/'), abs, root };
}

function listMdFiles(root, dir = root, out = []) {
  if (!fs.existsSync(dir)) return out;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name.startsWith('.')) continue;
      listMdFiles(root, abs, out);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      out.push(abs);
    }
  }
  return out;
}

export function memoryTitle(content, fallback) {
  const m = String(content || '').match(/^#\s+(.+)$/m);
  return (m ? m[1].trim() : '') || fallback.replace(/\.md$/i, '');
}

export function listMemoryPages(memoryDir) {
  const root = path.resolve(memoryDir);
  const pages = [];
  for (const abs of listMdFiles(root)) {
    let stat;
    let content = '';
    try {
      stat = fs.statSync(abs);
      content = fs.readFileSync(abs, 'utf8');
    } catch {
      continue;
    }
    const name = path.relative(root, abs).split(path.sep).join('/');
    pages.push({
      name,
      title: memoryTitle(content, name),
      preview: content.replace(/\s+/g, ' ').trim().slice(0, 160),
      size: stat.size,
      mtime: stat.mtime.toISOString(),
    });
  }
  pages.sort((a, b) => {
    const rank = (n) => (n === 'profile.md' ? 0 : n === 'preferences.md' ? 1 : 2);
    return rank(a.name) - rank(b.name) || a.name.localeCompare(b.name);
  });
  return pages;
}

export function readMemoryPage(memoryDir, input) {
  const { name, abs } = resolveMemoryPath(memoryDir, input);
  if (!fs.existsSync(abs)) throw new WikiError('Memory page not found.', 404);
  const stat = fs.statSync(abs);
  if (!stat.isFile()) throw new WikiError('Memory page not found.', 404);
  return {
    name,
    content: fs.readFileSync(abs, 'utf8'),
    size: stat.size,
    mtime: stat.mtime.toISOString(),
  };
}

export function writeMemoryPage(memoryDir, input, content, { createOnly = false } = {}) {
  if (typeof content !== 'string') throw new WikiError('content must be a string.');
  if (Buffer.byteLength(content, 'utf8') > MAX_MEMORY_BYTES) {
    throw new WikiError('Memory page is too large (max 512 KB).');
  }
  const { name, abs } = resolveMemoryPath(memoryDir, input);
  if (createOnly && fs.existsSync(abs)) throw new WikiError(`Memory page "${name}" already exists.`, 409);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf8');
  const stat = fs.statSync(abs);
  return { name, size: stat.size, mtime: stat.mtime.toISOString() };
}

export function deleteMemoryPage(memoryDir, input) {
  const { name, abs, root } = resolveMemoryPath(memoryDir, input);
  if (!fs.existsSync(abs)) throw new WikiError('Memory page not found.', 404);
  const stat = fs.statSync(abs);
  if (!stat.isFile()) throw new WikiError('Memory page not found.', 404);
  fs.unlinkSync(abs);
  // Clean up empty parent folders inside memory/ (never remove memory/ itself).
  let dir = path.dirname(abs);
  while (dir !== root && dir.startsWith(root + path.sep)) {
    try {
      if (fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
      else break;
    } catch {
      break;
    }
    dir = path.dirname(dir);
  }
  return { ok: true, name };
}

function parseFrontmatter(content) {
  const text = String(content || '');
  const m = text.match(/^---\s*\n([\s\S]*?)\n---\s*(?:\n|$)/);
  if (!m) return { data: {}, body: text };
  const data = {};
  for (const line of m[1].split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    let value = line.slice(idx + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    data[key] = value;
  }
  return { data, body: text.slice(m[0].length) };
}

export function listSkillCards(skillsDir) {
  const root = path.resolve(skillsDir);
  if (!fs.existsSync(root)) return [];
  const cards = [];
  let entries;
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return [];
  }
  for (const entry of entries) {
    if (!entry.isDirectory() || !SKILL_NAME_RE.test(entry.name)) continue;
    const abs = path.join(root, entry.name, 'SKILL.md');
    if (!fs.existsSync(abs)) continue;
    let content = '';
    let stat = null;
    try {
      content = fs.readFileSync(abs, 'utf8');
      stat = fs.statSync(abs);
    } catch {
      continue;
    }
    const { data, body } = parseFrontmatter(content);
    const heading = (body.match(/^#\s+(.+)$/m) || [])[1];
    const firstLine = body
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith('#') && !l.startsWith('---'));
    cards.push({
      name: entry.name,
      title: data.name || (heading ? heading.trim() : entry.name),
      description: data.description || (firstLine || '').slice(0, 240),
      mtime: stat ? stat.mtime.toISOString() : null,
    });
  }
  cards.sort((a, b) => a.name.localeCompare(b.name));
  return cards;
}

export function readSkillFile(skillsDir, input) {
  const name = String(input ?? '').trim();
  if (!SKILL_NAME_RE.test(name)) throw new WikiError('Invalid skill name.');
  const root = path.resolve(skillsDir);
  const abs = path.resolve(root, name, 'SKILL.md');
  const rel = path.relative(root, abs);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new WikiError('Invalid skill name.');
  if (!fs.existsSync(abs)) throw new WikiError('Skill not found.', 404);
  const stat = fs.statSync(abs);
  const content = fs.readFileSync(abs, 'utf8');
  const { data, body } = parseFrontmatter(content);
  const heading = (body.match(/^#\s+(.+)$/m) || [])[1];
  return {
    name,
    title: data.name || (heading ? heading.trim() : name),
    description: data.description || '',
    content,
    size: stat.size,
    mtime: stat.mtime.toISOString(),
  };
}
