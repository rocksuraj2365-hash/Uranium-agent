// Shared test helpers: temp workspace, test config, scripted mock provider.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../src/config.js';

export function makeTempDir(prefix = 'uranium-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function makeTestConfig(root, env = {}) {
  return loadConfig({
    WORKSPACE_ROOT: root,
    SESSIONS_DIR: path.join(root, 'data', 'sessions'),
    MEMORY_DIR: path.join(root, 'memory'),
    GENERATED_DIR: path.join(root, 'generated'),
    MAX_ITERATIONS: '6',
    MAX_TOOL_OUTPUT: '4000',
    MAX_CONTEXT_CHARS: '60000',
    MAX_RETRIES: '0',
    REQUEST_TIMEOUT_MS: '5000',
    GEMINI_API_KEY: 'test-gemini-key',
    ...env,
  });
}

export function toolCall(name, args = {}, id = `call_${name}_${Math.random().toString(36).slice(2, 7)}`) {
  return {
    role: 'assistant',
    content: '',
    tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(args) } }],
  };
}

export function textMessage(content) {
  return { role: 'assistant', content };
}

/** Scripted provider: returns queued responses in order and records every call. */
export function makeMockProvider(script = []) {
  const queue = [...script];
  const calls = [];
  return {
    provider: 'mock',
    model: 'mock-1',
    calls,
    async complete(messages, options = {}) {
      calls.push({ messages: JSON.parse(JSON.stringify(messages)), tools: options.tools || [] });
      if (queue.length === 0) throw new Error('Mock provider ran out of scripted responses.');
      const next = queue.shift();
      const message = typeof next === 'function' ? await next(messages, options) : next;
      return { message, finishReason: message.tool_calls ? 'tool_calls' : 'stop' };
    },
    remaining() {
      return queue.length;
    },
  };
}
