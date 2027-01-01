// File tools: read_file, write_file, edit_file, list_dir, grep, find. All sandboxed to root.
import fs from 'node:fs';
import path from 'node:path';
import { resolveSafePath, toRelative, globToRegExp, SandboxError } from './sandbox.js';

const SKIP_DIRS = new Set(['node_modules', '.git', '.cache', 'dist', 'build', '.next', 'coverage']);

function clip(text, max) {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}\n... [truncated ${text.length - max} chars]`;
}

export function readFile(root, { path: relPath, offset, limit } = {}, { maxOutput = 20000 } = {}) {
  const abs = resolveSafePath(root, relPath, { mustExist: true });
  const stat = fs.statSync(abs);
  if (stat.isDirectory()) throw new Error(`"${relPath}" is a directory. Use list_dir.`);
  if (stat.size > 2 * 1024 * 1024) throw new Error(`File too large (${stat.size} bytes). Max 2MB.`);
  const content = fs.readFileSync(abs, 'utf8');
  if (content.includes('\0')) throw new Error(`"${relPath}" looks like a binary file.`);
  const lines = content.split('\n');
  const start = Math.max(0, (Number(offset) || 1) - 1);
  const count = Math.max(1, Math.min(Number(limit) || 400, 2000));
  const slice = lines.slice(start, start + count);
  const numbered = slice.map((l, i) => `${start + i + 1}: ${l}`).join('\n');
  const more = start + count < lines.length ? `\n... (${lines.length - (start + count)} more lines)` : '';
  return clip(numbered + more, maxOutput);
}

export function writeFile(root, { path: relPath, content } = {}) {
  if (typeof content !== 'string') throw new Error('content must be a string.');
  const abs = resolveSafePath(root, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf8');
  return `Wrote ${content.length} chars to ${toRelative(root, abs)}`;
}

export function editFile(root, { path: relPath, old_text, new_text, replace_all } = {}) {
  if (typeof old_text !== 'string' || old_text.length === 0) {
    throw new Error('old_text must be a non-empty string.');
  }
  if (typeof new_text !== 'string') throw new Error('new_text must be a string.');
  const abs = resolveSafePath(root, relPath, { mustExist: true });
  const before = fs.readFileSync(abs, 'utf8');
  if (!before.includes(old_text)) {
    throw new Error('old_text was not found in the file. Read the file again and copy the exact text.');
  }
  let after;
  let count = 0;
  if (replace_all) {
    after = before.split(old_text).join(new_text);
    count = before.split(old_text).length - 1;
  } else {
    const first = before.indexOf(old_text);
    const last = before.lastIndexOf(old_text);
    if (first !== last) {
      throw new Error('old_text appears more than once. Add more context or set replace_all=true.');
    }
    after = before.slice(0, first) + new_text + before.slice(first + old_text.length);
    count = 1;
  }
  fs.writeFileSync(abs, after, 'utf8');
  return `Edited ${toRelative(root, abs)} (${count} replacement${count === 1 ? '' : 's'}).`;
}

export function deleteFile(root, { path: relPath } = {}) {
  const abs = resolveSafePath(root, relPath, { mustExist: true });
  const stat = fs.lstatSync(abs);
  if (stat.isDirectory()) throw new Error('delete_file only deletes files, not directories.');
  fs.unlinkSync(abs);
  return `Deleted ${toRelative(root, abs)}.`;
}

export function listDir(root, { path: relPath } = {}) {
  const abs = resolveSafePath(root, relPath ?? '.', { mustExist: true });
  const stat = fs.statSync(abs);
  if (!stat.isDirectory()) throw new Error(`"${relPath}" is not a directory.`);
  const entries = fs.readdirSync(abs, { withFileTypes: true }).slice(0, 300);
  const lines = entries.map((e) => {
    let suffix = e.isDirectory() ? '/' : '';
    let size = '';
    try {
      const s = fs.statSync(path.join(abs, e.name));
      if (s.isFile()) size = ` (${s.size} bytes)`;
    } catch {
      /* ignore */
    }
    return `${e.name}${suffix}${size}`;
  });
  return lines.length ? lines.join('\n') : '(empty directory)';
}

function walk(root, startAbs, { maxFiles = 2000 } = {}) {
  const out = [];
  const stack = [startAbs];
  while (stack.length && out.length < maxFiles) {
    const dir = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      if (out.length >= maxFiles) break;
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) {
        if (SKIP_DIRS.has(e.name)) continue;
        stack.push(path.join(dir, e.name));
      } else if (e.isFile()) {
        out.push(path.join(dir, e.name));
      }
    }
  }
  return out;
}

export function grep(root, { pattern, path: relPath, glob, ignore_case, max_results } = {}) {
  if (!pattern) throw new Error('pattern is required.');
  let re;
  try {
    re = new RegExp(pattern, ignore_case ? 'i' : '');
  } catch (err) {
    throw new Error(`Invalid regex: ${err.message}`);
  }
  const abs = resolveSafePath(root, relPath ?? '.', { mustExist: true });
  const stat = fs.statSync(abs);
  const files = stat.isDirectory() ? walk(root, abs) : [abs];
  const globRe = glob ? globToRegExp(glob) : null;
  const limit = Math.max(1, Math.min(Number(max_results) || 60, 300));
  const matches = [];

  for (const file of files) {
    const rel = toRelative(root, file);
    if (globRe && !globRe.test(rel) && !globRe.test(path.basename(rel))) continue;
    let text;
    try {
      const s = fs.statSync(file);
      if (s.size > 1024 * 1024) continue;
      text = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    if (text.includes('\0')) continue;
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      re.lastIndex = 0;
      if (re.test(lines[i])) {
        matches.push(`${rel}:${i + 1}: ${lines[i].trim().slice(0, 300)}`);
        if (matches.length >= limit) break;
      }
    }
    if (matches.length >= limit) break;
  }
  return matches.length ? matches.join('\n') : 'No matches found.';
}

export function find(root, { pattern, path: relPath } = {}) {
  if (!pattern) throw new Error('pattern is required.');
  const abs = resolveSafePath(root, relPath ?? '.', { mustExist: true });
  const globRe = globToRegExp(pattern);
  const files = walk(root, abs);
  const hits = [];
  for (const file of files) {
    const rel = toRelative(root, file);
    if (globRe.test(rel) || globRe.test(path.basename(rel))) hits.push(rel);
    if (hits.length >= 200) break;
  }
  return hits.length ? hits.join('\n') : 'No files found.';
}

export { SandboxError };
