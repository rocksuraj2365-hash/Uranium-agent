import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir, makeTestConfig, makeMockProvider, textMessage } from './helpers.js';
import { SessionStore } from '../src/sessions.js';
import { createAgent } from '../src/agent.js';
import { createAppServer } from '../server.js';

const TOKEN = 'test-access-token-123';

async function startServer({ env = {}, script = [textMessage('ok')] } = {}) {
  const root = makeTempDir();
  const config = makeTestConfig(root, env);
  const store = new SessionStore(config.sessionsDir);
  const provider = makeMockProvider(script);
  const agent = createAgent({ config, provider, store });
  const server = createAppServer({ config, provider, store, agent });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

function postJson(base, pathname, body, headers = {}) {
  return fetch(`${base}${pathname}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

function cookiePair(setCookie) {
  return String(setCookie || '').split(';')[0];
}

test('auth: unauthenticated requests are redirected or 401, public routes stay open', async () => {
  const { base, close } = await startServer({ env: { ACCESS_TOKEN: TOKEN } });
  try {
    const page = await fetch(`${base}/`, { redirect: 'manual' });
    assert.equal(page.status, 302);
    assert.equal(page.headers.get('location'), '/login');

    const appJs = await fetch(`${base}/app.js`, { redirect: 'manual' });
    assert.ok([302, 401].includes(appJs.status));

    const api = await fetch(`${base}/api/sessions`);
    assert.equal(api.status, 401);
    assert.match((await api.json()).error, /Unauthorized/i);

    const chat = await postJson(base, '/api/chat', { message: 'hi' });
    assert.equal(chat.status, 401);

    const health = await fetch(`${base}/health`);
    assert.equal(health.status, 200);
    const healthData = await health.json();
    assert.equal(healthData.ok, true);
    assert.equal(healthData.authEnabled, true);

    const loginPage = await fetch(`${base}/login`);
    assert.equal(loginPage.status, 200);
    assert.match(await loginPage.text(), /Sign in/);

    const css = await fetch(`${base}/styles.css`);
    assert.equal(css.status, 200);
    assert.match(css.headers.get('content-type'), /css/);
  } finally {
    await close();
  }
});

test('auth: login rejects wrong token and sets signed cookie on right token', async () => {
  const { base, close } = await startServer({ env: { ACCESS_TOKEN: TOKEN } });
  try {
    const wrong = await postJson(base, '/api/login', { token: 'wrong-token' });
    assert.equal(wrong.status, 401);
    assert.equal(wrong.headers.get('set-cookie'), null);

    const right = await postJson(base, '/api/login', { token: TOKEN });
    assert.equal(right.status, 200);
    const setCookie = right.headers.get('set-cookie');
    assert.ok(setCookie);
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /SameSite=Lax/);
    assert.match(setCookie, /Max-Age=2592000/);
    assert.doesNotMatch(setCookie, /Secure/);

    const secure = await postJson(base, '/api/login', { token: TOKEN }, { 'x-forwarded-proto': 'https' });
    assert.equal(secure.status, 200);
    assert.match(secure.headers.get('set-cookie'), /Secure/);
  } finally {
    await close();
  }
});

test('auth: valid cookie authorizes pages and APIs, tampered cookie is rejected', async () => {
  const { base, close } = await startServer({
    env: { ACCESS_TOKEN: TOKEN },
    script: [textMessage('cookie ok')],
  });
  try {
    const login = await postJson(base, '/api/login', { token: TOKEN });
    const cookie = cookiePair(login.headers.get('set-cookie'));
    assert.match(cookie, /^uranium_auth=\d+\.[^;]+$/);

    const page = await fetch(`${base}/`, { headers: { Cookie: cookie }, redirect: 'manual' });
    assert.equal(page.status, 200);

    const sessions = await fetch(`${base}/api/sessions`, { headers: { Cookie: cookie } });
    assert.equal(sessions.status, 200);

    const chat = await postJson(base, '/api/chat', { message: 'hi' }, { Cookie: cookie });
    assert.equal(chat.status, 200);
    assert.equal((await chat.json()).reply, 'cookie ok');

    const tampered = cookie.slice(0, -1) + (cookie.endsWith('a') ? 'b' : 'a');
    const bad = await fetch(`${base}/api/sessions`, { headers: { Cookie: tampered } });
    assert.equal(bad.status, 401);
    const badPage = await fetch(`${base}/`, { headers: { Cookie: tampered }, redirect: 'manual' });
    assert.equal(badPage.status, 302);
    assert.equal(badPage.headers.get('location'), '/login');

    // Already logged-in users visiting /login go to the app.
    const loginAgain = await fetch(`${base}/login`, { headers: { Cookie: cookie }, redirect: 'manual' });
    assert.equal(loginAgain.status, 302);
    assert.equal(loginAgain.headers.get('location'), '/');
  } finally {
    await close();
  }
});

test('auth: bearer token works for API routes only', async () => {
  const { base, close } = await startServer({
    env: { ACCESS_TOKEN: TOKEN },
    script: [textMessage('bearer ok')],
  });
  try {
    const list = await fetch(`${base}/api/sessions`, {
      headers: { Authorization: `Bearer ${TOKEN}` },
    });
    assert.equal(list.status, 200);

    const chat = await postJson(
      base,
      '/api/chat',
      { message: 'hi' },
      { Authorization: `Bearer ${TOKEN}` }
    );
    assert.equal(chat.status, 200);
    assert.equal((await chat.json()).reply, 'bearer ok');

    const wrong = await fetch(`${base}/api/sessions`, {
      headers: { Authorization: 'Bearer nope' },
    });
    assert.equal(wrong.status, 401);

    const page = await fetch(`${base}/`, {
      headers: { Authorization: `Bearer ${TOKEN}` },
      redirect: 'manual',
    });
    assert.equal(page.status, 302);
    assert.equal(page.headers.get('location'), '/login');
  } finally {
    await close();
  }
});

test('auth: logout clears the auth cookie', async () => {
  const { base, close } = await startServer({ env: { ACCESS_TOKEN: TOKEN } });
  try {
    const login = await postJson(base, '/api/login', { token: TOKEN });
    const cookie = cookiePair(login.headers.get('set-cookie'));

    const logout = await postJson(base, '/api/logout', {}, { Cookie: cookie });
    assert.equal(logout.status, 200);
    const setCookie = logout.headers.get('set-cookie');
    assert.ok(setCookie);
    assert.match(setCookie, /Max-Age=0/);
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /SameSite=Lax/);

    const after = await fetch(`${base}/api/sessions`);
    assert.equal(after.status, 401);
  } finally {
    await close();
  }
});

test('auth: login attempts are rate limited after 10 tries per IP', async () => {
  const { base, close } = await startServer({ env: { ACCESS_TOKEN: TOKEN } });
  try {
    for (let i = 0; i < 10; i += 1) {
      const res = await postJson(base, '/api/login', { token: `wrong-${i}` });
      assert.equal(res.status, 401, `attempt ${i + 1} should be 401`);
    }
    const blocked = await postJson(base, '/api/login', { token: TOKEN });
    assert.equal(blocked.status, 429);
    assert.match((await blocked.json()).error, /Too many login attempts/);
  } finally {
    await close();
  }
});

test('auth: production without ACCESS_TOKEN fails closed with 503', async () => {
  for (const env of [{ NODE_ENV: 'production' }, { RENDER: 'true' }]) {
    const { base, close } = await startServer({ env: { ...env, ACCESS_TOKEN: '', AGENT_TOKEN: '' } });
    try {
      const page = await fetch(`${base}/`);
      assert.equal(page.status, 503);
      assert.match(await page.text(), /ACCESS_TOKEN/);

      const api = await fetch(`${base}/api/sessions`);
      assert.equal(api.status, 503);
      assert.match((await api.json()).error, /ACCESS_TOKEN/);

      const health = await fetch(`${base}/health`);
      assert.equal(health.status, 503);

      const css = await fetch(`${base}/styles.css`);
      assert.equal(css.status, 503);
    } finally {
      await close();
    }
  }
});

test('auth: local dev without ACCESS_TOKEN keeps app open (no auth)', async () => {
  const { base, close } = await startServer({ env: { ACCESS_TOKEN: '', AGENT_TOKEN: '' } });
  try {
    const health = await (await fetch(`${base}/health`)).json();
    assert.equal(health.authEnabled, false);
    const page = await fetch(`${base}/`);
    assert.equal(page.status, 200);
    const api = await fetch(`${base}/api/sessions`);
    assert.equal(api.status, 200);
  } finally {
    await close();
  }
});
