#!/usr/bin/env node
// Uranium Agent CLI: one-shot (`node cli.js "prompt"`) or interactive (`node cli.js`).
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { loadEnvFile } from './src/env.js';
import { loadConfig } from './src/config.js';
import { createProvider } from './src/provider.js';
import { SessionStore } from './src/sessions.js';
import { createAgent, PENDING } from './src/agent.js';

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const c = {
  dim: (s) => (useColor ? `\x1b[2m${s}\x1b[0m` : s),
  bold: (s) => (useColor ? `\x1b[1m${s}\x1b[0m` : s),
  cyan: (s) => (useColor ? `\x1b[36m${s}\x1b[0m` : s),
  yellow: (s) => (useColor ? `\x1b[33m${s}\x1b[0m` : s),
  green: (s) => (useColor ? `\x1b[32m${s}\x1b[0m` : s),
  red: (s) => (useColor ? `\x1b[31m${s}\x1b[0m` : s),
};

function helpText() {
  return `${c.bold('Uranium Agent CLI')}

Usage:
  node cli.js "your prompt"            one-shot (new session)
  node cli.js -s <sessionId> "prompt"  continue a saved session
  node cli.js                          interactive chat

Options:
  -s, --session <id>   resume a session
  --no-stream          disable live streaming for this run
  -h, --help           show this help

Interactive commands:
  /new                 start a new session
  /sessions            list saved sessions
  /session <id>        switch to a session
  /history             show current session messages
  /help                show help
  /exit                quit
`;
}

function parseArgs(argv) {
  const opts = { sessionId: null, prompt: null, help: false, stream: undefined };
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') opts.help = true;
    else if (a === '-s' || a === '--session') opts.sessionId = argv[++i] || null;
    else if (a === '--no-stream') opts.stream = false;
    else if (a === '--stream') opts.stream = true;
    else rest.push(a);
  }
  if (rest.length) opts.prompt = rest.join(' ');
  return opts;
}

async function main() {
  loadEnvFile();
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(helpText());
    return;
  }

  const config = loadConfig();
  if (args.stream === false) config.stream = false;
  if (args.stream === true) config.stream = true;

  if (!config.provider) {
    console.error(c.red(`\n✖ ${config.providerError || 'Provider not configured'}`));
    console.error(c.dim('\nFix: copy .env.example to .env and add GEMINI_API_KEY or GROK_API_KEY.\n'));
    process.exitCode = 1;
    return;
  }

  const provider = createProvider(config);
  const store = new SessionStore(config.sessionsDir);
  const agent = createAgent({ config, provider, store });

  let rl = null;
  const getRl = () => {
    if (!rl) rl = readline.createInterface({ input, output });
    return rl;
  };

  console.log(c.dim(`Uranium Agent • ${provider.provider}/${provider.model} • workspace: ${config.workspaceRoot}`));
  if (config.autoApprove) console.log(c.yellow('AUTO_APPROVE=1 — risky bash commands run without asking.'));

  // Run one user turn and walk through any approval pauses.
  async function runTurn(runFn) {
    let result;
    for (;;) {
      let streamed = false;
      const onDelta = config.stream
        ? (delta) => {
            streamed = true;
            process.stdout.write(delta);
          }
        : null;
      result = await runFn({ onDelta });
      if (result.status === PENDING) {
        if (streamed) process.stdout.write('\n');
        const a = result.approval;
        console.log('');
        console.log(c.yellow('⚠  Approval needed'));
        console.log(`   ${a.description}`);
        console.log(c.dim(`   reasons: ${a.reasons.join(', ')}`));
        let answer = '';
        try {
          answer = (await getRl().question('   Run this? [y/N] ')).trim().toLowerCase();
        } catch {
          answer = 'n';
        }
        const approved = answer === 'y' || answer === 'yes';
        runFn = (o) => agent.resume(result.sessionId, { approvalId: a.id, approved, ...o });
        continue;
      }
      if (result.status === 'done') {
        if (streamed) process.stdout.write('\n');
        else console.log(`\n${result.reply}\n`);
        if (streamed && !result.reply?.endsWith('\n')) console.log('');
      } else {
        console.log(`\n${c.yellow(result.reply || 'Stopped.')}\n`);
      }
      return result;
    }
  }

  try {
    if (args.prompt) {
      if (args.sessionId && !store.get(args.sessionId)) {
        console.error(c.red(`Session "${args.sessionId}" not found.`));
        process.exitCode = 1;
        return;
      }
      const result = await runTurn((o) => agent.run(args.sessionId, args.prompt, o));
      if (result.sessionId) console.log(c.dim(`session: ${result.sessionId}`));
      return;
    }

    // Interactive mode
    let sessionId = args.sessionId;
    if (sessionId && !store.get(sessionId)) {
      console.log(c.yellow(`Session "${sessionId}" not found — starting a new one.`));
      sessionId = null;
    }
    console.log(c.dim('Type a message, or /help for commands.\n'));
    const r = getRl();
    for (;;) {
      let line;
      try {
        line = (await r.question(c.cyan('you> '))).trim();
      } catch {
        break;
      }
      if (!line) continue;
      if (line === '/exit' || line === '/quit') break;
      if (line === '/help') {
        console.log(helpText());
        continue;
      }
      if (line === '/new') {
        sessionId = null;
        console.log(c.dim('Started a new session.\n'));
        continue;
      }
      if (line === '/sessions') {
        const list = store.list();
        if (!list.length) console.log(c.dim('No saved sessions.\n'));
        for (const s of list.slice(0, 15)) {
          console.log(`${s.id === sessionId ? '*' : ' '} ${s.id}  ${c.dim(s.updatedAt)}  ${s.title}${s.pending ? c.yellow(' [pending approval]') : ''}`);
        }
        console.log('');
        continue;
      }
      if (line.startsWith('/session ')) {
        const id = line.slice(9).trim();
        if (store.get(id)) {
          sessionId = id;
          console.log(c.dim(`Switched to ${id}.\n`));
        } else console.log(c.red('Session not found.\n'));
        continue;
      }
      if (line === '/history') {
        const s = sessionId ? store.get(sessionId) : null;
        if (!s) console.log(c.dim('No active session.\n'));
        else {
          for (const m of s.messages) {
            if (m.role === 'user') console.log(c.cyan(`you: ${m.content}`));
            else if (m.role === 'assistant' && m.content) console.log(`${c.bold('agent:')} ${m.content}`);
            else if (m.role === 'assistant' && m.tool_calls) console.log(c.dim(`agent → ${m.tool_calls.map((t) => t.function.name).join(', ')}`));
            else if (m.role === 'tool') console.log(c.dim(`tool: ${String(m.content).slice(0, 160)}`));
          }
          console.log('');
        }
        continue;
      }

      try {
        const result = await runTurn((o) => agent.run(sessionId, line, o));
        sessionId = result.sessionId || sessionId;
        if (result.sessionId) console.log(c.dim(`session: ${result.sessionId}\n`));
      } catch (err) {
        console.error(c.red(`\n✖ ${err?.message || err}\n`));
        if (err?.message?.includes('pending approval')) continue;
      }
    }
  } catch (err) {
    console.error(c.red(`\n✖ ${err?.message || err}\n`));
    process.exitCode = 1;
  } finally {
    if (rl) rl.close();
  }
}

main();
