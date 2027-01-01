import test from 'node:test';
import assert from 'node:assert/strict';
import { makeTempDir, makeTestConfig, makeMockProvider, textMessage } from './helpers.js';
import { SessionStore } from '../src/sessions.js';
import { createAgent } from '../src/agent.js';
import { createAppServer } from '../server.js';

const GOOGLE_ENV = {
  GOOGLE_CLIENT_ID: 'client-123.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'google-secret-456',
};

function getSetCookies(res) {
  if (typeof res.headers.getSetCookie === 'function') return res.headers.getSetCookie();
  const raw = res.headers.get('set-cookie');
  if (!raw) return [];
  return raw.split(/,(?=\s*[^;=]+=)/).map((s) => s.trim());
}

function cookiePair(setCookie) {
  return String(setCookie || '').split(';')[0];
}

function makeGoogleFetch({
  idToken = 'mock-id-token',
  profile = {
    aud: GOOGLE_ENV.GOOGLE_CLIENT_ID,
    email: 'rocksuraj2365@gmail.com',
    email_verified: 'true',
  },
  tokenOk = true,
  tokeninfoOk = true,
} = {}) {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    const u = String(url);
    calls.push({ url: u, options });
    if (u.startsWith('https://oauth2.googleapis.com/tokeninfo')) {
      return {
        ok: tokeninfoOk,
        status: tokeninfoOk ? 200 : 401,
        json: async () => (tokeninfoOk ? profile : { error: 'invalid_token' }),
      };
    }
    if (u === 'https://oauth2.googleapis.com/token') {
      return {
        ok: tokenOk,
        status: tokenOk ? 200 : 400,
        json: async () => (tokenOk ? { id_token: idToken } : { error: 'invalid_grant' }),
      };
    }
    throw new Error(`Unexpected fetch: ${u}`);
  };
  fetchImpl.calls = calls;
  return fetchImpl;
}

async function startServer({ env = {}, fetchImpl, script = [textMessage('google ok')] } = {}) {
  const root = makeTempDir();
  const config = makeTestConfig(root, env);
  const store = new SessionStore(config.sessionsDir);
  const provider = makeMockProvider(script);
  const agent = createAgent({ config, provider, store });
  const server = createAppServer({ config, provider, store, agent, fetchImpl });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base,
    config,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function startGoogleFlow(base) {
  const start = await fetch(`${base}/auth/google`, { redirect: 'manual' });
  assert.equal(start.status, 302);
  const location = new URL(start.headers.get('location'));
  const state = location.searchParams.get('state');
  assert.ok(state);
  const setCookies = getSetCookies(start);
  const stateCookie = cookiePair(setCookies.find((c) => c.startsWith('uranium_oauth_state=')));
  assert.ok(stateCookie);
  return { start, location, state, stateCookie, setCookies };
}

test('google oauth: login page shows Google button and /auth/google redirects with state cookie', async () => {
  const { base, close } = await startServer({ env: GOOGLE_ENV });
  try {
    const login = await fetch(`${base}/login`);
    assert.equal(login.status, 200);
    const html = await login.text();
    assert.match(html, /Sign in with Google/);
    assert.match(html, /href="\/auth\/google"/);

    const { location, setCookies } = await startGoogleFlow(base);
    assert.equal(location.origin + location.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
    assert.equal(location.searchParams.get('client_id'), GOOGLE_ENV.GOOGLE_CLIENT_ID);
    assert.equal(location.searchParams.get('response_type'), 'code');
    assert.match(location.searchParams.get('scope'), /openid/);
    assert.match(location.searchParams.get('scope'), /email/);
    assert.match(location.searchParams.get('scope'), /profile/);
    assert.equal(
      location.searchParams.get('redirect_uri'),
      `https://${new URL(base).host}/auth/google/callback`
    );

    const stateSetCookie = setCookies.find((c) => c.startsWith('uranium_oauth_state='));
    assert.ok(stateSetCookie);
    assert.match(stateSetCookie, /HttpOnly/);
    assert.match(stateSetCookie, /SameSite=Lax/);
    assert.match(stateSetCookie, /Max-Age=600/);
  } finally {
    await close();
  }
});

test('google oauth: callback accepts allowed verified email and sets session cookie', async () => {
  const fetchImpl = makeGoogleFetch();
  const { base, close } = await startServer({ env: GOOGLE_ENV, fetchImpl });
  try {
    const { state, stateCookie } = await startGoogleFlow(base);
    const callback = await fetch(
      `${base}/auth/google/callback?code=auth-code-1&state=${encodeURIComponent(state)}`,
      { headers: { Cookie: stateCookie }, redirect: 'manual' }
    );
    assert.equal(callback.status, 302);
    assert.equal(callback.headers.get('location'), '/');

    const setCookies = getSetCookies(callback);
    const authSetCookie = setCookies.find((c) => c.startsWith('uranium_auth='));
    assert.ok(authSetCookie, 'session cookie should be set');
    assert.match(authSetCookie, /HttpOnly/);
    assert.match(authSetCookie, /SameSite=Lax/);
    assert.match(authSetCookie, /Max-Age=2592000/);
    const clearState = setCookies.find((c) => c.startsWith('uranium_oauth_state='));
    assert.ok(clearState);
    assert.match(clearState, /Max-Age=0/);

    // Verify the Google calls: code exchange + tokeninfo verification.
    assert.equal(fetchImpl.calls.length, 2);
    const tokenCall = fetchImpl.calls[0];
    assert.equal(tokenCall.url, 'https://oauth2.googleapis.com/token');
    assert.equal(tokenCall.options.method, 'POST');
    const form = new URLSearchParams(tokenCall.options.body);
    assert.equal(form.get('code'), 'auth-code-1');
    assert.equal(form.get('client_id'), GOOGLE_ENV.GOOGLE_CLIENT_ID);
    assert.equal(form.get('client_secret'), GOOGLE_ENV.GOOGLE_CLIENT_SECRET);
    assert.equal(form.get('grant_type'), 'authorization_code');
    assert.equal(
      form.get('redirect_uri'),
      `https://${new URL(base).host}/auth/google/callback`
    );

    const tokenInfoCall = fetchImpl.calls[1];
    const tokenInfoUrl = new URL(tokenInfoCall.url);
    assert.equal(tokenInfoUrl.origin + tokenInfoUrl.pathname, 'https://oauth2.googleapis.com/tokeninfo');
    assert.equal(tokenInfoUrl.searchParams.get('id_token'), 'mock-id-token');

    // The issued cookie authenticates protected routes (Google-only auth mode).
    const authCookie = cookiePair(authSetCookie);
    const sessions = await fetch(`${base}/api/sessions`, { headers: { Cookie: authCookie } });
    assert.equal(sessions.status, 200);

    const chat = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: authCookie },
      body: JSON.stringify({ message: 'hi' }),
    });
    assert.equal(chat.status, 200);
    assert.equal((await chat.json()).reply, 'google ok');
  } finally {
    await close();
  }
});

test('google oauth: callback rejects missing or mismatched state (CSRF)', async () => {
  const fetchImpl = makeGoogleFetch();
  const { base, close } = await startServer({ env: GOOGLE_ENV, fetchImpl });
  try {
    const { state, stateCookie } = await startGoogleFlow(base);

    const missingCookie = await fetch(
      `${base}/auth/google/callback?code=auth-code-1&state=${encodeURIComponent(state)}`,
      { redirect: 'manual' }
    );
    assert.equal(missingCookie.status, 400);
    assert.equal(
      getSetCookies(missingCookie).some((c) => c.startsWith('uranium_auth=')),
      false
    );

    const wrongState = await fetch(`${base}/auth/google/callback?code=auth-code-1&state=attacker-state`, {
      headers: { Cookie: stateCookie },
      redirect: 'manual',
    });
    assert.equal(wrongState.status, 400);
    assert.equal(
      getSetCookies(wrongState).some((c) => c.startsWith('uranium_auth=')),
      false
    );
    assert.equal(fetchImpl.calls.length, 0, 'Google should not be called when state is invalid');
  } finally {
    await close();
  }
});

test('google oauth: callback rejects email outside allowlist with 403 and no session', async () => {
  const fetchImpl = makeGoogleFetch({
    profile: {
      aud: GOOGLE_ENV.GOOGLE_CLIENT_ID,
      email: 'someone-else@example.com',
      email_verified: 'true',
    },
  });
  const { base, close } = await startServer({ env: GOOGLE_ENV, fetchImpl });
  try {
    const { state, stateCookie } = await startGoogleFlow(base);
    const res = await fetch(
      `${base}/auth/google/callback?code=auth-code-2&state=${encodeURIComponent(state)}`,
      { headers: { Cookie: stateCookie }, redirect: 'manual' }
    );
    assert.equal(res.status, 403);
    const body = await res.text();
    assert.match(body, /not allowed/i);
    assert.equal(
      getSetCookies(res).some((c) => c.startsWith('uranium_auth=')),
      false
    );
    assert.doesNotMatch(body, /mock-id-token/);
    assert.doesNotMatch(body, /google-secret-456/);
  } finally {
    await close();
  }
});

test('google oauth: custom ALLOWED_EMAILS comma-separated list accepts listed email', async () => {
  const fetchImpl = makeGoogleFetch({
    profile: {
      aud: GOOGLE_ENV.GOOGLE_CLIENT_ID,
      email: 'Second.User@Example.com',
      email_verified: true,
    },
  });
  const { base, close } = await startServer({
    env: { ...GOOGLE_ENV, ALLOWED_EMAILS: 'first@example.com, second.user@example.com' },
    fetchImpl,
  });
  try {
    const { state, stateCookie } = await startGoogleFlow(base);
    const res = await fetch(
      `${base}/auth/google/callback?code=auth-code-3&state=${encodeURIComponent(state)}`,
      { headers: { Cookie: stateCookie }, redirect: 'manual' }
    );
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), '/');
    assert.ok(getSetCookies(res).some((c) => c.startsWith('uranium_auth=')));
  } finally {
    await close();
  }
});

test('google oauth: rejects unverified email, wrong audience and token errors without leaking secrets', async () => {
  const cases = [
    {
      name: 'unverified email',
      profile: {
        aud: GOOGLE_ENV.GOOGLE_CLIENT_ID,
        email: 'rocksuraj2365@gmail.com',
        email_verified: false,
      },
    },
    {
      name: 'wrong audience',
      profile: {
        aud: 'some-other-client',
        email: 'rocksuraj2365@gmail.com',
        email_verified: 'true',
      },
    },
  ];
  for (const testCase of cases) {
    const fetchImpl = makeGoogleFetch({ profile: testCase.profile });
    const { base, close } = await startServer({ env: GOOGLE_ENV, fetchImpl });
    try {
      const { state, stateCookie } = await startGoogleFlow(base);
      const res = await fetch(
        `${base}/auth/google/callback?code=secret-code&state=${encodeURIComponent(state)}`,
        { headers: { Cookie: stateCookie }, redirect: 'manual' }
      );
      assert.equal(res.status, 401, testCase.name);
      const body = await res.text();
      assert.doesNotMatch(body, /mock-id-token/);
      assert.doesNotMatch(body, /google-secret-456/);
      assert.doesNotMatch(body, /secret-code/);
      assert.equal(
        getSetCookies(res).some((c) => c.startsWith('uranium_auth=')),
        false,
        testCase.name
      );
    } finally {
      await close();
    }
  }

  const failingTokenFetch = makeGoogleFetch({ tokenOk: false });
  const { base, close } = await startServer({ env: GOOGLE_ENV, fetchImpl: failingTokenFetch });
  try {
    const { state, stateCookie } = await startGoogleFlow(base);
    const res = await fetch(
      `${base}/auth/google/callback?code=secret-code&state=${encodeURIComponent(state)}`,
      { headers: { Cookie: stateCookie }, redirect: 'manual' }
    );
    assert.equal(res.status, 401);
    const body = await res.text();
    assert.doesNotMatch(body, /google-secret-456/);
    assert.doesNotMatch(body, /secret-code/);
  } finally {
    await close();
  }
});

test('google oauth: production allows Google-only auth and still fails closed when incomplete', async () => {
  const fetchImpl = makeGoogleFetch();
  const { base, close } = await startServer({
    env: { ...GOOGLE_ENV, NODE_ENV: 'production', ACCESS_TOKEN: '', AGENT_TOKEN: '' },
    fetchImpl,
  });
  try {
    const health = await fetch(`${base}/health`);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).authEnabled, true);

    const page = await fetch(`${base}/`, { redirect: 'manual' });
    assert.equal(page.status, 302);
    assert.equal(page.headers.get('location'), '/login');

    const { state, stateCookie } = await startGoogleFlow(base);
    const res = await fetch(
      `${base}/auth/google/callback?code=auth-code-4&state=${encodeURIComponent(state)}`,
      { headers: { Cookie: stateCookie }, redirect: 'manual' }
    );
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), '/');
  } finally {
    await close();
  }

  // Only client id without secret is not enough: production must fail closed.
  const incomplete = await startServer({
    env: {
      NODE_ENV: 'production',
      ACCESS_TOKEN: '',
      AGENT_TOKEN: '',
      GOOGLE_CLIENT_ID: GOOGLE_ENV.GOOGLE_CLIENT_ID,
      GOOGLE_CLIENT_SECRET: '',
    },
  });
  try {
    const page = await fetch(`${incomplete.base}/`);
    assert.equal(page.status, 503);
    assert.match(await page.text(), /ACCESS_TOKEN/);
  } finally {
    await incomplete.close();
  }
});
