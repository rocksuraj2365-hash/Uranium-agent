import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveProvider,
  loadConfig,
  DEFAULT_BASE_URLS,
  DEFAULT_MODELS,
} from '../src/config.js';
import {
  buildPayload,
  buildHeaders,
  friendlyHttpError,
  consumeSseStream,
  createProvider,
  ProviderError,
} from '../src/provider.js';
import { parseEnvFile } from '../src/env.js';

test('resolveProvider auto-selects gemini when only GEMINI_API_KEY is set', () => {
  const p = resolveProvider({ GEMINI_API_KEY: 'g-key' });
  assert.equal(p.provider, 'gemini');
  assert.equal(p.baseUrl, DEFAULT_BASE_URLS.gemini);
  assert.equal(p.model, 'gemini-3.5-flash-lite');
  assert.equal(p.apiKey, 'g-key');
});

test('resolveProvider auto-selects grok when only GROK_API_KEY is set', () => {
  const p = resolveProvider({ GROK_API_KEY: 'x-key' });
  assert.equal(p.provider, 'grok');
  assert.equal(p.baseUrl, 'https://api.x.ai/v1');
  assert.equal(p.model, DEFAULT_MODELS.grok);
});

test('resolveProvider respects explicit AI_PROVIDER and custom model', () => {
  const p = resolveProvider({
    AI_PROVIDER: 'grok',
    GEMINI_API_KEY: 'g-key',
    GROK_API_KEY: 'x-key',
    GROK_MODEL: 'grok-3',
  });
  assert.equal(p.provider, 'grok');
  assert.equal(p.model, 'grok-3');
  assert.equal(p.apiKey, 'x-key');
});

test('resolveProvider throws helpful errors', () => {
  assert.throws(() => resolveProvider({}), /GEMINI_API_KEY or GROK_API_KEY/);
  assert.throws(() => resolveProvider({ AI_PROVIDER: 'gemini' }), /GEMINI_API_KEY is missing/);
  assert.throws(() => resolveProvider({ AI_PROVIDER: 'openai', GROK_API_KEY: 'k' }), /Unknown AI_PROVIDER/);
});

test('loadConfig applies defaults and flags', () => {
  const cfg = loadConfig({ GEMINI_API_KEY: 'k', AUTO_APPROVE: '1', MAX_ITERATIONS: '3', PORT: '4321' });
  assert.equal(cfg.provider.provider, 'gemini');
  assert.equal(cfg.autoApprove, true);
  assert.equal(cfg.maxIterations, 3);
  assert.equal(cfg.port, 4321);
  assert.equal(cfg.maxToolOutput, 8000);
});

test('buildPayload sends OpenAI-compatible fields only', () => {
  const tools = [{ type: 'function', function: { name: 'bash', parameters: { type: 'object' } } }];
  const payload = buildPayload({ model: 'gemini-3.5-flash-lite', messages: [{ role: 'user', content: 'hi' }], tools, stream: false });
  assert.deepEqual(Object.keys(payload).sort(), ['messages', 'model', 'stream', 'tool_choice', 'tools']);
  assert.equal(payload.model, 'gemini-3.5-flash-lite');
  assert.equal(payload.stream, false);
  assert.equal(payload.tool_choice, 'auto');
  assert.equal(payload.tools.length, 1);
});

test('buildPayload omits tools when none are provided', () => {
  const payload = buildPayload({ model: 'grok-4', messages: [], tools: [] });
  assert.equal('tools' in payload, false);
  assert.equal('tool_choice' in payload, false);
  assert.equal(payload.stream, false);
});

test('buildHeaders sets bearer auth and accept type', () => {
  const h = buildHeaders('secret-key', true);
  assert.equal(h.Authorization, 'Bearer secret-key');
  assert.equal(h.Accept, 'text/event-stream');
  assert.equal(buildHeaders('k', false).Accept, 'application/json');
});

test('friendlyHttpError explains auth, quota and server errors', () => {
  assert.match(friendlyHttpError(401, '{"error":{"message":"bad key"}}', 'gemini'), /API key rejected.*bad key/);
  assert.match(friendlyHttpError(429, 'quota', 'grok'), /rate limit \/ quota exceeded/);
  assert.match(friendlyHttpError(503, 'down', 'gemini'), /server error/);
});

test('createProvider sends a non-streaming request and returns the assistant message', async () => {
  const cfg = loadConfig({ GROK_API_KEY: 'xai-test', MAX_RETRIES: '0' });
  let seen = null;
  const fakeFetch = async (url, init) => {
    seen = { url, init, body: JSON.parse(init.body) };
    return new Response(
      JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'hello ji' }, finish_reason: 'stop' }] }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    );
  };
  const provider = createProvider(cfg, { fetchImpl: fakeFetch });
  const res = await provider.complete([{ role: 'user', content: 'hi' }], { tools: [] });
  assert.equal(seen.url, 'https://api.x.ai/v1/chat/completions');
  assert.equal(seen.init.headers.Authorization, 'Bearer xai-test');
  assert.equal(seen.body.model, 'grok-4');
  assert.equal(seen.body.stream, false);
  assert.equal(res.message.content, 'hello ji');
});

test('createProvider retries a 429 and then succeeds', async () => {
  const cfg = loadConfig({ GEMINI_API_KEY: 'k', MAX_RETRIES: '1', REQUEST_TIMEOUT_MS: '5000' });
  let attempts = 0;
  const fakeFetch = async () => {
    attempts++;
    if (attempts === 1) return new Response('{"error":{"message":"slow down"}}', { status: 429 });
    return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'ok' } }] }), { status: 200 });
  };
  const provider = createProvider(cfg, { fetchImpl: fakeFetch });
  const res = await provider.complete([{ role: 'user', content: 'hi' }]);
  assert.equal(attempts, 2);
  assert.equal(res.message.content, 'ok');
});

test('createProvider does not retry a 401 and surfaces ProviderError', async () => {
  const cfg = loadConfig({ GEMINI_API_KEY: 'bad', MAX_RETRIES: '3' });
  let attempts = 0;
  const fakeFetch = async () => {
    attempts++;
    return new Response('{"error":{"message":"invalid api key"}}', { status: 401 });
  };
  const provider = createProvider(cfg, { fetchImpl: fakeFetch });
  await assert.rejects(
    () => provider.complete([{ role: 'user', content: 'hi' }]),
    (err) => err instanceof ProviderError && err.status === 401 && /API key rejected/.test(err.message)
  );
  assert.equal(attempts, 1);
});

test('consumeSseStream assembles content and streamed tool calls', async () => {
  const sse = [
    'data: {"choices":[{"delta":{"content":"Hel"}}]}',
    '',
    'data: {"choices":[{"delta":{"content":"lo"}}]}',
    '',
    'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_1","type":"function","function":{"name":"read_file","arguments":"{\\"path\\":"}}]}}]}',
    '',
    'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\\"a.txt\\"}"}}]},"finish_reason":"tool_calls"}]}',
    '',
    'data: [DONE]',
    '',
  ].join('\n');
  const chunks = [sse.slice(0, 70), sse.slice(70, 180), sse.slice(180)];
  const body = new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(new TextEncoder().encode(c));
      controller.close();
    },
  });
  const deltas = [];
  const { message, finishReason } = await consumeSseStream(body, (d) => deltas.push(d));
  assert.equal(message.content, 'Hello');
  assert.deepEqual(deltas, ['Hel', 'lo']);
  assert.equal(finishReason, 'tool_calls');
  assert.equal(message.tool_calls.length, 1);
  assert.equal(message.tool_calls[0].id, 'call_1');
  assert.equal(message.tool_calls[0].function.name, 'read_file');
  assert.deepEqual(JSON.parse(message.tool_calls[0].function.arguments), { path: 'a.txt' });
});

test('parseEnvFile parses quotes, comments and export prefix', () => {
  const parsed = parseEnvFile(
    ['# comment', 'A=1', 'B="two words"', "C='x # y'", 'export D=plain # trailing', 'INVALID LINE'].join('\n')
  );
  assert.deepEqual(parsed, { A: '1', B: 'two words', C: 'x # y', D: 'plain' });
});

test('createProvider rotates through multiple keys on 429 and uses fallback providers', async () => {
  const cfg = loadConfig({
    GEMINI_API_KEY: 'key-1',
    GEMINI_API_KEYS: 'key-2, key-3',
    GROQ_API_KEY: 'groq-key',
    MAX_RETRIES: '0',
  });
  assert.equal(cfg.provider.apiKeys.length, 3);
  assert.ok(cfg.provider.fallbacks.some((f) => f.provider === 'groq'));
  const seenKeys = [];
  const fakeFetch = async (url, opts) => {
    seenKeys.push(opts.headers.Authorization);
    if (url.includes('generativelanguage')) {
      return new Response('{"error":{"message":"quota"}}', { status: 429 });
    }
    return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'fallback ok' } }] }), { status: 200 });
  };
  const provider = createProvider(cfg, { fetchImpl: fakeFetch });
  const res = await provider.complete([{ role: 'user', content: 'hi' }]);
  assert.equal(res.message.content, 'fallback ok');
  assert.equal(res.provider, 'groq');
  // All 3 gemini keys were tried before falling back.
  assert.deepEqual(seenKeys.slice(0, 3), ['Bearer key-1', 'Bearer key-2', 'Bearer key-3']);
  assert.equal(seenKeys[seenKeys.length - 1], 'Bearer groq-key');
});

test('resolveProvider supports free fallback providers and model chains', () => {
  const p = resolveProvider({
    GEMINI_API_KEY: 'g',
    GROQ_API_KEY: 'q',
    OPENROUTER_API_KEY: 'o',
    CEREBRAS_API_KEY: 'c',
  });
  assert.ok(p.models.length >= 2);
  assert.deepEqual(p.fallbacks.map((f) => f.provider), ['groq', 'openrouter', 'cerebras']);
  assert.equal(p.fallbacks[0].baseUrl, 'https://api.groq.com/openai/v1');
});
