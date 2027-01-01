// Memory wiki: durable markdown notes in memory/profile.md, memory/preferences.md and memory/topics/<name>.md
import fs from 'node:fs';
import path from 'node:path';

const SAFE_TOPIC = /^[a-z0-9][a-z0-9_-]{0,48}$/i;

function today() {
  return new Date().toISOString().slice(0, 10);
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function cleanText(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function topicFile(memoryDir, topic) {
  const name = cleanText(topic || 'general').toLowerCase();
  if (!SAFE_TOPIC.test(name)) {
    throw new Error('topic must be 1-48 chars of letters, numbers, "-" or "_".');
  }
  return { name, abs: path.join(memoryDir, 'topics', `${name}.md`), rel: `memory/topics/${name}.md` };
}

function appendLine(abs, header, line) {
  ensureDir(path.dirname(abs));
  const prefix = fs.existsSync(abs) ? '' : `${header}\n\n`;
  fs.appendFileSync(abs, `${prefix}- [${today()}] ${line}\n`, 'utf8');
}

function listMemoryFiles(memoryDir) {
  const out = [];
  if (!fs.existsSync(memoryDir)) return out;
  const top = ['profile.md', 'preferences.md'];
  for (const name of top) {
    const abs = path.join(memoryDir, name);
    if (fs.existsSync(abs)) out.push(abs);
  }
  const topicsDir = path.join(memoryDir, 'topics');
  if (fs.existsSync(topicsDir)) {
    for (const name of fs.readdirSync(topicsDir).sort()) {
      if (!name.toLowerCase().endsWith('.md')) continue;
      out.push(path.join(topicsDir, name));
    }
  }
  // Include other hand-written markdown files (facts.md, custom notes) too.
  for (const name of fs.readdirSync(memoryDir).sort()) {
    if (!name.toLowerCase().endsWith('.md')) continue;
    if (name.toLowerCase() === 'readme.md' || top.includes(name)) continue;
    out.push(path.join(memoryDir, name));
  }
  return out;
}

export function rememberFact(memoryDir, { fact, topic } = {}) {
  const text = cleanText(fact);
  if (!text) throw new Error('fact is required.');
  const { abs, rel } = topicFile(memoryDir, topic || 'general');
  appendLine(abs, `# Topic: ${topic || 'general'}`, text);
  return `Remembered in ${rel}: "${text}"`;
}

export function recallFacts(memoryDir, { query, limit } = {}) {
  const files = listMemoryFiles(memoryDir);
  if (files.length === 0) return 'Memory wiki is empty. Save facts with remember_fact or update_profile.';
  const max = Math.max(1, Math.min(Number(limit) || 15, 50));
  const terms = cleanText(query).toLowerCase().split(/\s+/).filter(Boolean);
  const hits = [];
  for (const abs of files) {
    let content = '';
    try {
      content = fs.readFileSync(abs, 'utf8');
    } catch {
      continue;
    }
    const rel = `memory/${path.relative(memoryDir, abs).split(path.sep).join('/')}`;
    const lines = content.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line || line.startsWith('# ')) continue;
      const lower = line.toLowerCase();
      const score = terms.length === 0
        ? 1
        : terms.reduce((acc, t) => acc + (lower.includes(t) ? 1 : 0), 0);
      if (score > 0) hits.push({ rel, line, score, idx: hits.length });
    }
  }
  if (hits.length === 0) return terms.length ? `No memory matches "${query}".` : 'Memory wiki is empty.';
  const picked = terms.length === 0
    ? hits.slice(-max)
    : hits.sort((a, b) => b.score - a.score || a.idx - b.idx).slice(0, max).sort((a, b) => a.idx - b.idx);
  const text = picked.map((h) => `${h.rel}: ${h.line}`).join('\n');
  return text.length > 6000 ? `${text.slice(0, 6000)}\n... [truncated]` : text;
}

export function updateProfile(memoryDir, { target, topic, content, mode } = {}) {
  const text = cleanText(content);
  if (!text) throw new Error('content is required.');
  const which = cleanText(target || 'profile').toLowerCase();
  let abs;
  let rel;
  let header;
  if (which === 'profile' || which === 'preferences') {
    abs = path.join(memoryDir, `${which}.md`);
    rel = `memory/${which}.md`;
    header = `# ${which === 'profile' ? 'Profile' : 'Preferences'}`;
  } else if (which === 'topic' || which === 'topics') {
    const t = topicFile(memoryDir, topic);
    abs = t.abs;
    rel = t.rel;
    header = `# Topic: ${t.name}`;
  } else {
    throw new Error('target must be "profile", "preferences" or "topic" (with topic name).');
  }
  ensureDir(path.dirname(abs));
  const replace = String(mode || 'append').toLowerCase() === 'replace';
  if (replace) {
    fs.writeFileSync(abs, `${header}\n\n${text}\n`, 'utf8');
    return `Replaced ${rel}.`;
  }
  appendLine(abs, header, text);
  return `Updated ${rel}.`;
}

export function readMemoryIndex(memoryDir) {
  const files = listMemoryFiles(memoryDir);
  if (files.length === 0) return 'Memory wiki is empty (no profile, preferences or topics yet).';
  const rows = [];
  for (const abs of files) {
    let stat = null;
    let content = '';
    try {
      stat = fs.statSync(abs);
      content = fs.readFileSync(abs, 'utf8');
    } catch {
      continue;
    }
    const rel = `memory/${path.relative(memoryDir, abs).split(path.sep).join('/')}`;
    const heading = (content.match(/^#\s+(.+)$/m) || [])[1] || path.basename(abs);
    const entries = content.split('\n').filter((l) => l.trim().startsWith('- ')).length;
    const updated = stat ? stat.mtime.toISOString().slice(0, 10) : '';
    rows.push(`- ${rel} — ${heading.trim()} (${entries} note${entries === 1 ? '' : 's'}, updated ${updated})`);
  }
  return `Memory index:\n${rows.join('\n')}`;
}
