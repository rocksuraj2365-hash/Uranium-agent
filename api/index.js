// Vercel serverless entrypoint: wraps the same HTTP server used locally.
import fs from 'node:fs';
import { loadConfig } from '../src/config.js';
import { createProvider } from '../src/provider.js';
import { SessionStore } from '../src/sessions.js';
import { createAgent } from '../src/agent.js';
import { createAppServer } from '../server.js';

const env = { ...process.env };
if (process.env.VERCEL) {
  // Serverless filesystem is read-only except /tmp.
  env.WORKSPACE_ROOT = env.WORKSPACE_ROOT || '/tmp/uranium-agent';
  env.HOST = '0.0.0.0';
}
const config = loadConfig(env);
for (const dir of [config.workspaceRoot, config.memoryDir, config.sessionsDir, config.generatedDir]) {
  try { fs.mkdirSync(dir, { recursive: true }); } catch { /* ignore */ }
}

let provider = null;
let agent = null;
if (config.provider) {
  provider = createProvider(config);
  agent = createAgent({ config, provider, store: new SessionStore(config.sessionsDir) });
}
const server = createAppServer({ config, provider, store: new SessionStore(config.sessionsDir), agent });

export default function handler(req, res) {
  return server.emit('request', req, res);
}
