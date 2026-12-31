// Long-term memory stored as markdown files in ./memory/*.md
import fs from 'node:fs';
import path from 'node:path';

function listMemoryFiles(memoryDir) {
  if (!fs.existsSync(memoryDir)) return [];
  return fs
    .readdirSync(memoryDir)
    .filter((f) => f.toLowerCase().endsWith('.md') && f.toLowerCase() !== 'readme.md')
    .map((f) => path.join(memoryDir, f));
}

export function remember(memoryDir, { fact, file } = {}) {
  const text = String(fact || '').replace(/\s+/g, ' ').trim();
  if (!text) throw new Error('fact is required.');
  fs.mkdirSync(memoryDir, { recursive: true });
  const safeName = String(file || 'facts')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 40) || 'facts';
  const target = path.join(memoryDir, `${safeName}.md`);
  const date = new Date().toISOString().slice(0, 10);
  const prefix = fs.existsSync(target) ? '' : `# ${safeName}\n\n`;
  fs.appendFileSync(target, `${prefix}- [${date}] ${text}\n`, 'utf8');
  return `Remembered: "${text}" (saved to memory/${safeName}.md)`;
}

export function recall(memoryDir, { query, limit } = {}) {
  const files = listMemoryFiles(memoryDir);
  if (files.length === 0) return 'No memories saved yet.';
  const max = Math.max(1, Math.min(Number(limit) || 15, 50));
  const q = String(query || '').trim().toLowerCase();
  const terms = q.split(/\s+/).filter(Boolean);

  const all = [];
  for (const file of files) {
    let content;
    try {
      content = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    const lines = content.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line || line.startsWith('# ')) continue;
      const lower = line.toLowerCase();
      if (terms.length === 0) {
        all.push({ file: path.basename(file), line, score: 0, idx: i });
      } else {
        const score = terms.reduce((acc, t) => acc + (lower.includes(t) ? 1 : 0), 0);
        if (score > 0) all.push({ file: path.basename(file), line, score, idx: i });
      }
    }
  }
  if (all.length === 0) return q ? `No memories matching "${query}".` : 'No memories saved yet.';

  let picked;
  if (terms.length === 0) {
    picked = all.slice(-max);
  } else {
    picked = all
      .sort((a, b) => b.score - a.score || a.idx - b.idx)
      .slice(0, max)
      .sort((a, b) => a.file.localeCompare(b.file) || a.idx - b.idx);
  }
  const out = picked.map((m) => `${m.file}: ${m.line}`).join('\n');
  return out.length > 6000 ? `${out.slice(0, 6000)}\n... [truncated]` : out;
}
