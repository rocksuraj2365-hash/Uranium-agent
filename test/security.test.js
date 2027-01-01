import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir, makeTestConfig, makeMockProvider, toolCall, textMessage } from './helpers.js';
import {
  SCOPE_ERROR,
  assertInScope,
  isTargetAllowed,
  getAllowedTargets,
  dnsLookup,
  headersCheck,
  portScan,
  inputProbe,
  SAFE_PAYLOADS,
  DIR_WORDLIST,
  auditLog,
} from '../src/tools/security.js';
import { createToolkit, TOOL_NAMES } from '../src/tools/index.js';
import { createAgent } from '../src/agent.js';
import { SessionStore } from '../src/sessions.js';
import { classifyBashCommand } from '../src/tools/bash.js';

function newConfig(env = {}) {
  const root = makeTempDir('maxai-sec-');
  return { root, config: makeTestConfig(root, env) };
}

test('security scope: allowlist accepts rozhost.in + subdomains and rejects others/private IPs', () => {
  assert.deepEqual(getAllowedTargets({}), ['rozhost.in', '*.rozhost.in']);
  assert.equal(assertInScope('rozhost.in').hostname, 'rozhost.in');
  assert.equal(assertInScope('https://sub.rozhost.in/path?x=1').hostname, 'sub.rozhost.in');
  assert.equal(assertInScope('a.b.rozhost.in').hostname, 'a.b.rozhost.in');
  assert.equal(isTargetAllowed('https://sub.rozhost.in'), true);

  for (const bad of ['evil.com', 'https://rozhost.in.evil.com/', 'notrozhost.in', 'https://evil.com/rozhost.in', '']) {
    assert.equal(isTargetAllowed(bad), false, `${bad} must be rejected`);
    assert.throws(() => assertInScope(bad), (err) => err.message === SCOPE_ERROR);
  }
  // Wildcard must not match the apex suffix itself or unrelated domains.
  assert.equal(isTargetAllowed('example.org'), false);

  // Private / localhost literals are rejected even if explicitly allowlisted.
  for (const bad of ['127.0.0.1', 'http://127.0.0.1:3000', 'localhost', 'http://localhost/admin', '10.0.0.5', '192.168.1.1', '169.254.169.254', '::1']) {
    assert.throws(() => assertInScope(bad, { allowedTargets: ['127.0.0.1', 'localhost', '10.0.0.5', '192.168.1.1', '169.254.169.254', '::1'] }), (err) => err.message === SCOPE_ERROR);
  }

  // Custom env allowlist works and is case-insensitive.
  assert.equal(assertInScope('Sub.Example.COM', { env: { SECURITY_ALLOWED_TARGETS: 'example.com,*.example.com' } }).hostname, 'sub.example.com');
  assert.throws(() => assertInScope('rozhost.in', { env: { SECURITY_ALLOWED_TARGETS: 'example.com' } }), /Out of scope/);
});

test('security tools are registered and risky ones require approval', () => {
  for (const name of ['dns_lookup', 'whois_lookup', 'tls_info', 'headers_check', 'port_scan', 'web_fingerprint', 'dir_scan', 'input_probe']) {
    assert.ok(TOOL_NAMES.includes(name), `missing security tool ${name}`);
  }
  const { config } = newConfig();
  const toolkit = createToolkit({ config });
  assert.equal(toolkit.approvalFor('dns_lookup', { target: 'rozhost.in' }), null);
  assert.equal(toolkit.approvalFor('headers_check', { target: 'rozhost.in' }), null);
  assert.ok(toolkit.approvalFor('port_scan', { target: 'rozhost.in' }));
  assert.ok(toolkit.approvalFor('dir_scan', { target: 'rozhost.in' }));
  assert.ok(toolkit.approvalFor('input_probe', { url: 'https://rozhost.in/?q=1', parameter: 'q' }));
  assert.equal(toolkit.approvalFor('web_fingerprint', { target: 'rozhost.in' }), null);

  // Security CLIs through bash still hit the approval guard.
  for (const cmd of ['nmap -sV rozhost.in', 'sqlmap -u https://rozhost.in/?id=1', 'nikto -h rozhost.in', 'whatweb rozhost.in', 'gobuster dir -u https://rozhost.in', 'ffuf -u https://rozhost.in/FUZZ']) {
    assert.equal(classifyBashCommand(cmd).risky, true, `${cmd} should be flagged risky`);
  }
});

test('dns_lookup uses mocked DNS, stays in scope and writes the audit log', async () => {
  const { root, config } = newConfig();
  const fakeDns = {
    resolve4: async () => ['203.0.113.10'],
    resolve6: async () => [],
    resolveMx: async () => [{ exchange: 'mail.rozhost.in', priority: 10 }],
    resolveTxt: async () => [['v=spf1 -all']],
    resolveNs: async () => ['ns1.rozhost.in', 'ns2.rozhost.in'],
  };
  const out = await dnsLookup({ target: 'https://sub.rozhost.in' }, { config, dnsImpl: fakeDns });
  assert.match(out, /DNS lookup: sub\.rozhost\.in/);
  assert.match(out, /A: 203\.0\.113\.10/);
  assert.match(out, /MX: mail\.rozhost\.in \(priority 10\)/);
  assert.match(out, /TXT: v=spf1 -all/);
  assert.match(out, /NS: ns1\.rozhost\.in, ns2\.rozhost\.in/);

  await assert.rejects(() => dnsLookup({ target: 'evil.com' }, { config, dnsImpl: fakeDns }), /Out of scope/);

  const logFile = path.join(root, 'data', 'security-audit.log');
  assert.ok(fs.existsSync(logFile));
  const lines = fs.readFileSync(logFile, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const ok = lines.find((l) => l.tool === 'dns_lookup' && l.target.includes('sub.rozhost.in'));
  assert.ok(ok);
  assert.equal(typeof ok.timestamp, 'string');
  assert.match(ok.summary, /A=1/);
  assert.ok(lines.some((l) => l.tool === 'dns_lookup' && /error:.*Out of scope/.test(l.summary)));
});

test('headers_check reports response headers and missing security headers with mocked fetch', async () => {
  const { root, config } = newConfig();
  let seenUrl = null;
  const fakeFetch = async (url) => {
    seenUrl = url;
    return new Response('ok', {
      status: 200,
      headers: {
        server: 'nginx',
        'strict-transport-security': 'max-age=31536000',
        'x-content-type-options': 'nosniff',
        'x-frame-options': 'DENY',
      },
    });
  };
  const out = await headersCheck({ target: 'https://rozhost.in' }, { config, fetchImpl: fakeFetch });
  assert.equal(seenUrl, 'https://rozhost.in/');
  assert.match(out, /HTTP headers: 200/);
  assert.match(out, /server: nginx/);
  assert.match(out, /missing security headers: content-security-policy, referrer-policy, permissions-policy/);
  assert.ok(!/strict-transport-security/.test(out.split('missing security headers:')[1]));
  const log = fs.readFileSync(path.join(root, 'data', 'security-audit.log'), 'utf8');
  assert.match(log, /"tool":"headers_check"/);
  await assert.rejects(() => headersCheck({ target: 'https://evil.example' }, { config, fetchImpl: fakeFetch }), /Out of scope/);
});

test('port_scan uses limited concurrency, max 50 ports, 2s default timeout and scope lock', async () => {
  const { root, config } = newConfig();
  const probed = [];
  let active = 0;
  let maxActive = 0;
  const probe = async (host, port) => {
    active++;
    maxActive = Math.max(maxActive, active);
    probed.push(`${host}:${port}`);
    await new Promise((r) => setTimeout(r, 5));
    active--;
    return port === 80 || port === 443;
  };
  const out = await portScan({ target: 'rozhost.in', ports: [22, 80, 443, 8080], timeout: 2000 }, { config, probeImpl: probe });
  assert.match(out, /Port scan: rozhost\.in \(4 ports, timeout 2000ms\)/);
  assert.match(out, /open ports: 80, 443/);
  assert.equal(probed.length, 4);
  assert.ok(maxActive <= 8);

  await assert.rejects(() => portScan({ target: 'rozhost.in', ports: Array.from({ length: 51 }, (_, i) => i + 1) }, { config, probeImpl: probe }), /at most 50/);
  await assert.rejects(() => portScan({ target: 'evil.com', ports: [80] }, { config, probeImpl: probe }), /Out of scope/);
  await assert.rejects(() => portScan({ target: '127.0.0.1', ports: [80] }, { config, probeImpl: probe }), /Out of scope/);
  const log = fs.readFileSync(path.join(root, 'data', 'security-audit.log'), 'utf8');
  assert.match(log, /"tool":"port_scan".*open=80,443/);
});

test('input_probe payloads are non-destructive and probe returns evidence only', async () => {
  const forbidden = /\b(drop|delete|update|insert|truncate|alter|exec|xp_cmdshell|shutdown|union)\b/i;
  assert.ok(SAFE_PAYLOADS.length >= 4);
  for (const p of SAFE_PAYLOADS) {
    assert.ok(!forbidden.test(p.value), `unsafe payload: ${p.value}`);
    assert.ok(['sqli-error', 'sqli-boolean', 'sqli-time', 'xss'].includes(p.type));
  }
  assert.ok(DIR_WORDLIST.length >= 45 && DIR_WORDLIST.length <= 50);
  assert.equal(new Set(DIR_WORDLIST).size, DIR_WORDLIST.length);

  const { root, config } = newConfig();
  const requests = [];
  const fakeFetch = async (url, init = {}) => {
    requests.push({ url: String(url), method: init.method, body: init.body });
    const u = new URL(url);
    const value = init.method === 'POST' ? new URLSearchParams(init.body).get('q') : u.searchParams.get('q');
    if (value && value.includes("'")) {
      return new Response('You have an error in your SQL syntax near your query', { status: 500 });
    }
    if (value === '<maxai-xss-probe>') {
      return new Response(`<html>echo:${value}</html>`, { status: 200 });
    }
    return new Response('<html>ok</html>', { status: 200 });
  };
  const out = await inputProbe({ url: 'https://rozhost.in/search', parameter: 'q', method: 'GET' }, { config, fetchImpl: fakeFetch });
  assert.match(out, /non-destructive detection only/);
  assert.match(out, /\[sqli-error\]/);
  assert.match(out, /\[xss\]/);
  assert.match(out, /evidence only/);
  assert.ok(requests.length >= SAFE_PAYLOADS.length + 1);
  assert.ok(requests.every((r) => r.method === 'GET'));

  const postRequests = [];
  const postFetch = async (url, init = {}) => {
    postRequests.push({ url: String(url), method: init.method, body: init.body, type: init.headers['Content-Type'] });
    return new Response('ok', { status: 200 });
  };
  const postOut = await inputProbe({ url: 'https://rozhost.in/login?next=home', parameter: 'user', method: 'POST' }, { config, fetchImpl: postFetch });
  assert.match(postOut, /method: POST/);
  assert.ok(postRequests.every((r) => r.method === 'POST' && r.type === 'application/x-www-form-urlencoded' && r.body.includes('user=')));
  assert.ok(postRequests.every((r) => r.url.includes('next=home')));

  await assert.rejects(() => inputProbe({ url: 'https://evil.com/?q=1', parameter: 'q' }, { config, fetchImpl: fakeFetch }), /Out of scope/);
  await assert.rejects(() => inputProbe({ url: 'https://rozhost.in/?q=1', parameter: '' }, { config, fetchImpl: fakeFetch }), /parameter is required/);
  const log = fs.readFileSync(path.join(root, 'data', 'security-audit.log'), 'utf8');
  assert.match(log, /"tool":"input_probe".*findings=/);
});

test('input_probe approval flow emits SSE tool_start/tool_end and works with AUTO_APPROVE=1', async () => {
  const { root, config } = newConfig();
  const store = new SessionStore(config.sessionsDir);
  const fakeFetch = async () => new Response('ok', { status: 200 });
  const toolkit = createToolkit({ config, fetchImpl: fakeFetch });
  const provider = makeMockProvider([
    toolCall('input_probe', { url: 'https://rozhost.in/?id=1', parameter: 'id' }),
    textMessage('Probe done.'),
  ]);
  const agent = createAgent({ config, provider, store, toolkit });
  const events = [];
  const first = await agent.run(null, 'probe id param', { onEvent: (e) => events.push(e) });
  assert.equal(first.status, 'pending_approval');
  assert.equal(first.approval.name, 'input_probe');
  assert.ok(events.some((e) => e.type === 'approval_required'));
  const resumed = [];
  const second = await agent.resume(first.sessionId, { approvalId: first.approval.id, approved: true, onEvent: (e) => resumed.push(e) });
  assert.equal(second.status, 'done');
  assert.ok(resumed.some((e) => e.type === 'tool_start' && e.name === 'input_probe'));
  assert.ok(resumed.some((e) => e.type === 'tool_end' && e.name === 'input_probe' && e.ok === true));
  assert.ok(fs.existsSync(path.join(root, 'data', 'security-audit.log')));
});

test('Dockerfile has required pentest packages, no USER line, and .dockerignore excludes runtime files', () => {
  const dockerfile = fs.readFileSync(path.join(process.cwd(), 'Dockerfile'), 'utf8');
  for (const pkg of ['nmap', 'sqlmap', 'nikto', 'whatweb', 'gobuster', 'ffuf', 'dnsutils', 'whois', 'openssl', 'curl', 'ca-certificates', 'python3', 'python3-pip', 'netcat-openbsd', 'iputils-ping', 'jq', 'git']) {
    assert.match(dockerfile, new RegExp(`\\b${pkg}\\b`), `Dockerfile missing package ${pkg}`);
  }
  assert.match(dockerfile, /FROM node:20-bookworm/);
  assert.match(dockerfile, /--no-install-recommends/);
  assert.match(dockerfile, /rm -rf \/var\/lib\/apt\/lists\/\*/);
  assert.match(dockerfile, /npm ci --omit=dev/);
  assert.match(dockerfile, /EXPOSE 3000/);
  assert.match(dockerfile, /CMD \["node", "server\.js"\]/);
  assert.ok(!/^\s*USER\s+/m.test(dockerfile), 'Dockerfile must not drop root with USER');

  const ignore = fs.readFileSync(path.join(process.cwd(), '.dockerignore'), 'utf8');
  for (const entry of ['node_modules', '.git', 'data', 'generated']) {
    assert.ok(ignore.split(/\r?\n/).includes(entry), `.dockerignore missing ${entry}`);
  }
});

test('system prompt documents authorized security scope and non-destructive limits', () => {
  const { config } = newConfig();
  // Avoid importing prompt twice elsewhere; build via agent prompt module.
  return import('../src/prompt.js').then(({ buildSystemPrompt }) => {
    const prompt = buildSystemPrompt(config);
    assert.match(prompt, /authorized security-testing assistant/i);
    assert.match(prompt, /SECURITY_ALLOWED_TARGETS/);
    assert.match(prompt, /rozhost\.in/);
    assert.match(prompt, /non-destructive/i);
    assert.match(prompt, /no DoS|never DoS/i);
    assert.match(prompt, /third-party/i);
    assert.match(prompt, /nmap, sqlmap, nikto, whatweb, gobuster/);
    assert.match(prompt, /offensive security/i);
  });
});
