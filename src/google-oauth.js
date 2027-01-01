// Google OAuth 2.0 helpers: consent URL, code exchange, id_token verification.
import crypto from 'node:crypto';
import { isHttpsRequest, safeEqual } from './auth.js';

export const OAUTH_STATE_COOKIE = 'uranium_oauth_state';
export const OAUTH_STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes

export class GoogleOAuthError extends Error {
  constructor(code) {
    super(code);
    this.name = 'GoogleOAuthError';
    this.code = code;
  }
}

export function createOAuthState() {
  return crypto.randomBytes(32).toString('base64url');
}

export function verifyOAuthState(cookieState, queryState) {
  if (!cookieState || !queryState) return false;
  return safeEqual(cookieState, queryState);
}

export function resolveGoogleRedirectUri(req, config) {
  if (config.googleRedirectUri) return config.googleRedirectUri;
  const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
  const host = forwardedHost || req.headers.host || 'localhost';
  return `https://${host}/auth/google/callback`;
}

export function oauthStateCookie(req, state) {
  const parts = [
    `${OAUTH_STATE_COOKIE}=${state}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.floor(OAUTH_STATE_TTL_MS / 1000)}`,
  ];
  if (isHttpsRequest(req)) parts.push('Secure');
  return parts.join('; ');
}

export function clearOAuthStateCookie(req) {
  const parts = [
    `${OAUTH_STATE_COOKIE}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ];
  if (isHttpsRequest(req)) parts.push('Secure');
  return parts.join('; ');
}

export function buildGoogleAuthUrl({ clientId, redirectUri, state }) {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid email profile');
  url.searchParams.set('state', state);
  url.searchParams.set('prompt', 'select_account');
  return url.toString();
}

export async function exchangeGoogleCode({ code, clientId, clientSecret, redirectUri, fetchImpl }) {
  const body = new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
  });
  let res;
  try {
    res = await fetchImpl('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: body.toString(),
    });
  } catch {
    throw new GoogleOAuthError('token_exchange_failed');
  }
  if (!res || !res.ok) throw new GoogleOAuthError('token_exchange_failed');
  let data;
  try {
    data = await res.json();
  } catch {
    throw new GoogleOAuthError('token_exchange_failed');
  }
  if (!data || typeof data.id_token !== 'string' || !data.id_token) {
    throw new GoogleOAuthError('missing_id_token');
  }
  return data.id_token;
}

export async function verifyGoogleIdToken({ idToken, clientId, fetchImpl }) {
  const url = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`;
  let res;
  try {
    res = await fetchImpl(url, { headers: { Accept: 'application/json' } });
  } catch {
    throw new GoogleOAuthError('id_token_verification_failed');
  }
  if (!res || !res.ok) throw new GoogleOAuthError('id_token_verification_failed');
  let payload;
  try {
    payload = await res.json();
  } catch {
    throw new GoogleOAuthError('id_token_verification_failed');
  }
  if (!payload || typeof payload !== 'object') {
    throw new GoogleOAuthError('id_token_verification_failed');
  }
  if (payload.aud !== clientId) throw new GoogleOAuthError('audience_mismatch');
  const emailVerified = payload.email_verified === true || payload.email_verified === 'true';
  if (!emailVerified) throw new GoogleOAuthError('email_not_verified');
  if (typeof payload.email !== 'string' || !payload.email.trim()) {
    throw new GoogleOAuthError('missing_email');
  }
  return { ...payload, email: payload.email.trim().toLowerCase() };
}
