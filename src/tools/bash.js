// bash tool: sandboxed cwd, timeout, output cap, and risky-command detection for approval.
import { spawn } from 'node:child_process';
import { resolveSafePath } from './sandbox.js';
import { isTargetAllowed, NON_AUTHORIZED_SCOPE_ERROR } from './security.js';

const RISKY_RULES = [
  { re: /(^|[;&|]\s*)rm\s/, why: 'deletes files' },
  { re: /\b(rmdir|unlink|shred)\b/, why: 'deletes files' },
  { re: /\bdd\b/, why: 'raw disk write' },
  { re: /\bmkfs(\.[a-z0-9]+)?\b/i, why: 'formats a disk' },
  { re: /\b(mv|cp)\b/, why: 'moves/copies files' },
  { re: /\b(chmod|chown|chgrp)\b/, why: 'changes permissions/ownership' },
  { re: /\b(sudo|doas|su)\b/, why: 'privilege escalation' },
  { re: /\b(shutdown|reboot|halt|poweroff)\b/, why: 'system power command' },
  { re: /\bkill(all)?\b/, why: 'kills processes' },
  { re: /\btruncate\b/, why: 'truncates files' },
  { re: /\btee\b/, why: 'writes files' },
  { re: /\b(touch|mkdir)\b/, why: 'creates files/directories' },
  { re: /\bsed\b[^;&|]*\s-i(\s|$|\.)/, why: 'edits files in place' },
  { re: /\bgit\s+(push|reset|clean|checkout|switch|merge|rebase|branch\s+-D)\b/, why: 'changes git state' },
  { re: /\b(npm|pnpm|yarn)\s+(publish|unpublish|install|add|remove|uninstall)\b/, why: 'changes packages / publishes' },
  { re: /\b(curl|wget)\b[^|;&]*\|\s*(sh|bash|zsh|node|python3?|perl)\b/, why: 'pipes remote content into a shell/interpreter' },
  { re: /:\s*\(\s*\)\s*\{/, why: 'fork bomb pattern' },
  { re: /\b(diskutil|format|del|erase)\b/i, why: 'destructive command' },
  { re: /\b(nmap|sqlmap|nikto|whatweb|gobuster|ffuf)\b/i, why: 'runs a security scanning/exploitation CLI (only authorized in-scope targets)' },
];

const WRITE_REDIRECT = /(^|[^<>&])>>?/;
const OFFENSIVE_CLI_RE = /\b(nmap|sqlmap|nikto|whatweb|gobuster|ffuf|wpscan|masscan|hydra|dirb|wfuzz)\b/i;
const FILE_LIKE_EXT = /\.(txt|json|xml|html?|php|js|mjs|cjs|ts|md|log|csv|ya?ml|conf|ini|sh|bash|py|rb|pl|go|rs|java|sql|db|list|lst|out|tmp|bak|zip|tar|gz|png|jpe?g|gif|pdf)$/i;

/** Best-effort extraction of hosts/URLs from a shell command string. */
export function extractCommandTargets(command) {
  const cmd = String(command || '');
  const found = new Set();
  const urlRe = /https?:\/\/[^\s'"`<>]+/gi;
  for (const m of cmd.matchAll(urlRe)) {
    try {
      const u = new URL(m[0].replace(/[),;]+$/, ''));
      if (u.hostname) found.add(u.hostname.toLowerCase());
    } catch {
      /* ignore malformed URL */
    }
  }
  const stripped = cmd.replace(urlRe, ' ');
  for (let token of stripped.split(/\s+/)) {
    token = token.replace(/^['"`(]+|['"`),;]+$/g, '');
    if (!token || token.startsWith('-')) continue;
    token = token.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
    token = token.split('/')[0].split('?')[0].split('#')[0];
    if (token.includes('@')) token = token.split('@').pop();
    token = token.replace(/:\d+$/, '');
    if (!token) continue;
    const isIpv4 = /^\d{1,3}(\.\d{1,3}){3}$/.test(token);
    const isDomain = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(token);
    if (!isIpv4 && !isDomain) continue;
    if (FILE_LIKE_EXT.test(token)) continue;
    found.add(token.toLowerCase());
  }
  return [...found];
}

/**
 * Scoped security policy for security CLIs run through bash:
 * offensive tools are refused unless every detected target is in SECURITY_ALLOWED_TARGETS.
 */
export function checkBashTargetScope(command, env = process.env) {
  const cmd = String(command || '');
  if (!OFFENSIVE_CLI_RE.test(cmd)) return { allowed: true, blocked: false, targets: [] };
  const targets = extractCommandTargets(cmd);
  if (targets.length === 0) {
    return {
      allowed: false,
      blocked: true,
      targets,
      error: `Refused: ${NON_AUTHORIZED_SCOPE_ERROR} (no authorized target detected in command)`,
    };
  }
  const outOfScope = targets.filter((t) => !isTargetAllowed(t, env));
  if (outOfScope.length > 0) {
    return {
      allowed: false,
      blocked: true,
      targets,
      error: `Refused: ${NON_AUTHORIZED_SCOPE_ERROR} (blocked target: ${outOfScope.join(', ')})`,
    };
  }
  return { allowed: true, blocked: false, targets };
}

/** Remove harmless redirects so `2>&1` / `>/dev/null` are not treated as writes. */
function normalizeForRedirectCheck(command) {
  return command
    .replace(/\d*>&\d+/g, ' ')
    .replace(/\d*>>?\s*\/dev\/null\b/g, ' ')
    .replace(/&>\s*\/dev\/null\b/g, ' ');
}

/**
 * Returns { risky: boolean, reasons: string[] } for a shell command.
 * Risky commands require explicit approval unless AUTO_APPROVE=1.
 */
export function classifyBashCommand(command, env = process.env) {
  const cmd = String(command || '');
  const reasons = [];
  for (const rule of RISKY_RULES) {
    if (rule.re.test(cmd)) reasons.push(rule.why);
  }
  const normalized = normalizeForRedirectCheck(cmd);
  if (WRITE_REDIRECT.test(normalized)) reasons.push('redirects output into a file');
  const scope = checkBashTargetScope(cmd, env);
  if (scope.blocked) reasons.push(scope.error);
  return {
    risky: reasons.length > 0,
    reasons: [...new Set(reasons)],
    ...(scope.blocked ? { blocked: true, scopeError: scope.error } : {}),
  };
}

export function isRiskyCommand(command, env = process.env) {
  return classifyBashCommand(command, env).risky;
}

function stripSecrets(env) {
  const out = { ...env };
  for (const key of Object.keys(out)) {
    if (/(_API_KEY|_TOKEN|_SECRET|PASSWORD|CREDENTIAL)/i.test(key)) delete out[key];
  }
  return out;
}

export async function runBash(root, args = {}, { maxOutput = 8000, defaultTimeoutMs = 30000, maxTimeoutMs = 120000 } = {}) {
  const command = String(args.command || '').trim();
  if (!command) throw new Error('command is required.');
  const cwd = resolveSafePath(root, args.cwd || '.', { mustExist: true });
  const requested = Number(args.timeout);
  const timeoutMs = Math.min(
    Math.max(Number.isFinite(requested) && requested > 0 ? requested : defaultTimeoutMs, 1000),
    maxTimeoutMs
  );

  return await new Promise((resolve) => {
    const isWin = process.platform === 'win32';
    const child = spawn(command, {
      cwd,
      shell: isWin ? process.env.ComSpec || 'cmd.exe' : '/bin/bash',
      env: (() => {
        const env = { ...stripSecrets(process.env), CI: '1' };
        const parts = String(env.PATH || '').split(':').filter(Boolean);
        for (const dir of ['/usr/local/sbin', '/usr/local/bin', '/usr/sbin', '/usr/bin', '/sbin', '/bin']) {
          if (!parts.includes(dir)) parts.push(dir);
        }
        env.PATH = parts.join(':');
        return env;
      })(),
      detached: !isWin,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';
    let dropped = 0;
    let timedOut = false;
    let finished = false;
    const limit = maxOutput;

    const append = (chunk, which) => {
      const text = chunk.toString('utf8');
      const current = which === 'stdout' ? stdout : stderr;
      const room = limit - current.length;
      if (room <= 0) {
        dropped += text.length;
        return;
      }
      if (text.length <= room) {
        if (which === 'stdout') stdout += text;
        else stderr += text;
      } else {
        if (which === 'stdout') stdout += text.slice(0, room);
        else stderr += text.slice(0, room);
        dropped += text.length - room;
      }
    };

    child.stdout.on('data', (c) => append(c, 'stdout'));
    child.stderr.on('data', (c) => append(c, 'stderr'));

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        if (!isWin && child.pid) process.kill(-child.pid, 'SIGKILL');
        else child.kill('SIGKILL');
      } catch {
        /* ignore */
      }
    }, timeoutMs);

    const finish = (code, signal, error) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      const parts = [];
      parts.push(`exit_code: ${code === null || code === undefined ? 'null' : code}${signal ? ` (signal ${signal})` : ''}`);
      if (timedOut) parts.push(`timed_out: true after ${timeoutMs}ms`);
      if (error) parts.push(`error: ${error.message}`);
      if (dropped > 0) parts.push(`[output truncated: ${dropped} chars dropped]`);
      if (stdout) parts.push(`stdout:\n${stdout}`);
      if (stderr) parts.push(`stderr:\n${stderr}`);
      if (!stdout && !stderr) parts.push('(no output)');
      resolve(parts.join('\n'));
    };

    child.on('error', (err) => finish(null, null, err));
    child.on('close', (code, signal) => finish(code, signal));
  });
}
