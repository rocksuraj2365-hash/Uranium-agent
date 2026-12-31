// Workspace sandbox helpers: every file tool path must stay inside the workspace root.
import fs from 'node:fs';
import path from 'node:path';

export class SandboxError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SandboxError';
  }
}

function realOrResolved(p) {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
}

/**
 * Resolve a user/model supplied path against the workspace root.
 * Rejects absolute paths outside the root, `..` escapes, and symlink escapes.
 */
export function resolveSafePath(root, input, { mustExist = false } = {}) {
  const absRoot = path.resolve(root);
  const realRoot = realOrResolved(absRoot);
  const raw = input === undefined || input === null || input === '' ? '.' : String(input);
  if (raw.includes('\0')) throw new SandboxError('Path contains a null byte.');

  const candidate = path.resolve(absRoot, raw);
  const rel = path.relative(absRoot, candidate);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new SandboxError(`Path "${raw}" is outside the workspace root.`);
  }

  // Symlink check: realpath of the nearest existing ancestor must stay inside realRoot.
  let probe = candidate;
  while (!fs.existsSync(probe)) {
    const parent = path.dirname(probe);
    if (parent === probe) break;
    probe = parent;
  }
  const realProbe = realOrResolved(probe);
  const realRel = path.relative(realRoot, realProbe);
  if (realRel.startsWith('..') || path.isAbsolute(realRel)) {
    throw new SandboxError(`Path "${raw}" resolves outside the workspace root via a symlink.`);
  }

  if (mustExist && !fs.existsSync(candidate)) {
    throw new SandboxError(`Path "${raw}" does not exist.`);
  }
  return candidate;
}

export function toRelative(root, abs) {
  return path.relative(path.resolve(root), abs).split(path.sep).join('/') || '.';
}

/** Convert a simple glob (*, **, ?) into a RegExp matching posix-style relative paths. */
export function globToRegExp(glob) {
  let g = String(glob || '*').replace(/\\/g, '/').replace(/^\.\//, '');
  let re = '';
  for (let i = 0; i < g.length; i++) {
    const ch = g[i];
    if (ch === '*') {
      if (g[i + 1] === '*') {
        if (g[i + 2] === '/') {
          re += '(?:.*/)?';
          i += 2;
        } else {
          re += '.*';
          i += 1;
        }
      } else {
        re += '[^/]*';
      }
    } else if (ch === '?') {
      re += '[^/]';
    } else {
      re += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp(`^${re}$`);
}
