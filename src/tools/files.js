// File delivery tools: create_zip and list_generated_files.
// Everything is sandboxed to the workspace root; archives are written into generated/.
import fs from 'node:fs';
import path from 'node:path';
import { createZip } from './zip.js';
import { resolveSafePath, toRelative, SandboxError } from './sandbox.js';

const SKIP_DIRS = new Set(['node_modules', '.git', '.cache', 'dist', 'build', '.next', 'coverage']);
const MAX_ZIP_FILES = 5000;

function safeZipName(name) {
  const base = path
    .basename(String(name || '').trim())
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+/, '')
    .slice(0, 80);
  const stem = base.replace(/\.zip$/i, '') || `archive-${Date.now()}`;
  return `${stem}.zip`;
}

function walkDir(dirAbs, rootAbs, out, skipAbs) {
  const stack = [dirAbs];
  while (stack.length && out.length < MAX_ZIP_FILES) {
    const dir = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (out.length >= MAX_ZIP_FILES) break;
      const abs = path.join(dir, entry.name);
      if (abs === skipAbs) continue;
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        stack.push(abs);
      } else if (entry.isFile()) {
        out.push(abs);
      }
    }
  }
}

/**
 * Zip selected workspace files/folders (or the whole workspace when paths is omitted/empty)
 * into generated/<name>.zip. Returns metadata about the archive.
 */
export function createZipArchive(root, generatedDir, { name, paths } = {}) {
  const rootAbs = path.resolve(root);
  const genAbs = path.resolve(generatedDir || path.join(rootAbs, 'generated'));
  fs.mkdirSync(genAbs, { recursive: true });
  const fileName = safeZipName(name);
  const outAbs = path.resolve(genAbs, fileName);
  if (path.relative(genAbs, outAbs).startsWith('..') || path.dirname(outAbs) !== genAbs) {
    throw new SandboxError('Invalid zip file name.');
  }

  const selected = Array.isArray(paths)
    ? paths.map((p) => String(p ?? '').trim()).filter(Boolean)
    : [];
  const fileSet = new Map(); // abs -> entry name

  if (selected.length === 0) {
    const files = [];
    walkDir(rootAbs, rootAbs, files, outAbs);
    for (const abs of files) fileSet.set(abs, toRelative(rootAbs, abs));
  } else {
    for (const rel of selected) {
      const abs = resolveSafePath(rootAbs, rel, { mustExist: true });
      const stat = fs.statSync(abs);
      if (stat.isDirectory()) {
        const files = [];
        walkDir(abs, rootAbs, files, outAbs);
        for (const file of files) fileSet.set(file, toRelative(rootAbs, file));
      } else if (stat.isFile()) {
        fileSet.set(abs, toRelative(rootAbs, abs));
      }
    }
  }

  const entries = [];
  for (const [abs, entryName] of fileSet.entries()) {
    const data = fs.readFileSync(abs);
    entries.push({ name: entryName, data });
  }
  const buffer = createZip(entries);
  fs.writeFileSync(outAbs, buffer);
  const rel = toRelative(rootAbs, outAbs);
  return {
    path: rel,
    name: fileName,
    size: buffer.length,
    files: entries.length,
    entries: entries.map((e) => e.name),
  };
}

export function createZipTool(root, generatedDir, args = {}) {
  const info = createZipArchive(root, generatedDir, args);
  return [
    `Created ZIP archive: ${info.path}`,
    `Path: ${info.path}`,
    `Size: ${info.size} bytes`,
    `Files: ${info.files}`,
  ].join('\n');
}

/** List files in generated/ with size and mtime (top-level regular files, newest first). */
export function listGeneratedFiles(generatedDir) {
  const dir = path.resolve(generatedDir);
  if (!fs.existsSync(dir)) return [];
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out = [];
  for (const entry of entries) {
    if (!entry.isFile() || entry.isSymbolicLink()) continue;
    try {
      const stat = fs.statSync(path.join(dir, entry.name));
      out.push({
        name: entry.name,
        size: stat.size,
        mtime: stat.mtime.toISOString(),
        modifiedAt: stat.mtime.toISOString(),
      });
    } catch {
      /* ignore disappearing files */
    }
  }
  out.sort((a, b) => String(b.mtime).localeCompare(String(a.mtime)) || a.name.localeCompare(b.name));
  return out;
}

export function listGeneratedFilesTool(generatedDir) {
  const files = listGeneratedFiles(generatedDir);
  if (!files.length) return 'No generated files yet.';
  return files
    .map((f) => `generated/${f.name} — ${f.size} bytes — ${f.mtime}`)
    .join('\n');
}

/** Resolve a generated file name safely, rejecting traversal / nested paths. */
export function resolveGeneratedFile(generatedDir, name) {
  const raw = String(name ?? '').trim();
  if (!raw) throw new SandboxError('File name is required.');
  if (raw.includes('\0')) throw new SandboxError('Invalid file name.');
  if (raw !== path.basename(raw) || raw === '.' || raw === '..' || raw.includes('/') || raw.includes('\\')) {
    throw new SandboxError('Invalid file name.');
  }
  const dir = path.resolve(generatedDir);
  const abs = resolveSafePath(dir, raw, { mustExist: true });
  if (path.dirname(abs) !== dir) throw new SandboxError('Invalid file name.');
  const stat = fs.statSync(abs);
  if (!stat.isFile()) throw new SandboxError('Not a file.');
  return abs;
}

export function deleteGeneratedFile(generatedDir, name) {
  const abs = resolveGeneratedFile(generatedDir, name);
  fs.unlinkSync(abs);
  return { ok: true, name: path.basename(abs) };
}

export { SandboxError };


/** Best-effort ZIP central-directory parser: returns entry names (or null if not a valid zip). */
export function readZipEntries(absPath) {
  let fd;
  try {
    const stat = fs.statSync(absPath);
    if (stat.size < 22) return null;
    fd = fs.openSync(absPath, 'r');
    const tailLen = Math.min(stat.size, 65557);
    const tail = Buffer.alloc(tailLen);
    fs.readSync(fd, tail, 0, tailLen, stat.size - tailLen);
    let eocd = -1;
    for (let i = tail.length - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === 0x06054b50) {
        eocd = i;
        break;
      }
    }
    if (eocd === -1) return null;
    const total = tail.readUInt16LE(eocd + 10);
    const cdSize = tail.readUInt32LE(eocd + 12);
    const cdOffset = tail.readUInt32LE(eocd + 16);
    if (total > 5000 || cdOffset + cdSize > stat.size) return null;
    const cd = Buffer.alloc(Math.min(cdSize, 2 * 1024 * 1024));
    fs.readSync(fd, cd, 0, cd.length, cdOffset);
    const entries = [];
    let off = 0;
    for (let n = 0; n < total && off + 46 <= cd.length; n++) {
      if (cd.readUInt32LE(off) !== 0x02014b50) break;
      const nameLen = cd.readUInt16LE(off + 28);
      const extraLen = cd.readUInt16LE(off + 30);
      const commentLen = cd.readUInt16LE(off + 32);
      const compSize = cd.readUInt32LE(off + 20);
      const uncompSize = cd.readUInt32LE(off + 24);
      if (off + 46 + nameLen > cd.length) break;
      const name = cd.slice(off + 46, off + 46 + nameLen).toString('utf8');
      if (!name.endsWith('/')) entries.push({ name, size: uncompSize, compressedSize: compSize });
      off += 46 + nameLen + extraLen + commentLen;
    }
    return entries;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch { /* ignore */ }
    }
  }
}
