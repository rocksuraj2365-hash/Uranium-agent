// Authentication helpers: signed cookie sessions, bearer tokens, login rate limiting.
import crypto from 'node:crypto';

// Cookie names stay uranium_* for backwards compatibility with existing sessions.
export const AUTH_COOKIE_NAME = 'uranium_auth';
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const LOGIN_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
export const LOGIN_MAX_ATTEMPTS = 10;

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest();
}

/** Timing-safe string equality (hashing equalizes length so nothing leaks). */
export function safeEqual(a, b) {
  return crypto.timingSafeEqual(sha256(a), sha256(b));
}

export function parseCookies(header) {
  const out = {};
  const raw = String(header || '');
  if (!raw) return out;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key) out[key] = value;
  }
  return out;
}

export function isHttpsRequest(req) {
  const proto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return proto === 'https' || Boolean(req.socket?.encrypted);
}

export function getClientIp(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '')
    .split(',')[0]
    .trim();
  if (forwarded) return forwarded;
  return req.socket?.remoteAddress || 'unknown';
}

export function createAuth({
  token = '',
  sessionSecret = token,
  googleEnabled = false,
  isProduction = false,
  disabled = false,
  now = () => Date.now(),
} = {}) {
  const tokenEnabled = Boolean(token);
  const enabled = tokenEnabled || Boolean(googleEnabled);
  const signingSecret = sessionSecret || token;
  const failClosed = !enabled && isProduction && !disabled;
  const loginAttempts = new Map();

  function sign(expiry) {
    return crypto.createHmac('sha256', signingSecret).update(`uranium-auth:${expiry}`).digest('base64url');
  }

  function issueCookieValue() {
    const expiry = now() + SESSION_TTL_MS;
    return `${expiry}.${sign(expiry)}`;
  }

  function verifyCookieValue(value) {
    if (!value || typeof value !== 'string') return false;
    const dot = value.indexOf('.');
    if (dot <= 0) return false;
    const expiryStr = value.slice(0, dot);
    const sig = value.slice(dot + 1);
    if (!/^\d+$/.test(expiryStr) || !sig) return false;
    const expiry = Number(expiryStr);
    if (!Number.isFinite(expiry) || expiry <= now()) return false;
    return safeEqual(sig, sign(expiry));
  }

  function cookieHeader(value, { maxAgeMs = SESSION_TTL_MS, secure = false } = {}) {
    const parts = [
      `${AUTH_COOKIE_NAME}=${value}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Lax',
      `Max-Age=${Math.floor(maxAgeMs / 1000)}`,
    ];
    if (maxAgeMs <= 0) parts.push('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
    if (secure) parts.push('Secure');
    return parts.join('; ');
  }

  function hasValidCookie(req) {
    if (!enabled) return false;
    const cookies = parseCookies(req.headers.cookie);
    return verifyCookieValue(cookies[AUTH_COOKIE_NAME]);
  }

  function isAuthenticated(req, { allowApiToken = false } = {}) {
    if (!enabled) return true;
    if (hasValidCookie(req)) return true;
    if (allowApiToken && tokenEnabled) {
      const authHeader = String(req.headers.authorization || '');
      const match = authHeader.match(/^Bearer\s+(.+)$/i);
      if (match && safeEqual(match[1].trim(), token)) return true;
      // Legacy header kept for scripts/UI compatibility.
      const legacy = req.headers['x-agent-token'];
      if (legacy && safeEqual(String(legacy), token)) return true;
    }
    return false;
  }

  function checkLoginRate(ip) {
    const nowMs = now();
    let attempts = loginAttempts.get(ip) || [];
    attempts = attempts.filter((t) => nowMs - t < LOGIN_WINDOW_MS);
    if (attempts.length >= LOGIN_MAX_ATTEMPTS) {
      loginAttempts.set(ip, attempts);
      const retryAfterMs = Math.max(1000, LOGIN_WINDOW_MS - (nowMs - attempts[0]));
      return { allowed: false, retryAfterMs };
    }
    attempts.push(nowMs);
    loginAttempts.set(ip, attempts);
    return { allowed: true, retryAfterMs: 0 };
  }

  return {
    enabled,
    tokenEnabled,
    googleEnabled: Boolean(googleEnabled),
    failClosed,
    token,
    safeEqual,
    hasValidCookie,
    isAuthenticated,
    checkLoginRate,
    issueCookieValue,
    verifyCookieValue,
    cookieHeader,
    loginCookie(req) {
      return cookieHeader(issueCookieValue(), { maxAgeMs: SESSION_TTL_MS, secure: isHttpsRequest(req) });
    },
    clearCookie(req) {
      return cookieHeader('', { maxAgeMs: 0, secure: isHttpsRequest(req) });
    },
  };
}
