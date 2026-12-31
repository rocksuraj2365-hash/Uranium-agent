import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir, makeTestConfig } from './helpers.js';
import { resolveSafePath, globToRegExp, SandboxError } from '../src/tools/sandbox.js';
import { readFile, writeFile, editFile, listDir, grep, find } from '../src/tools/fs-tools.js';
import { classifyBashCommand, isRiskyCommand, runBash } from '../src/tools/bash.js';
import { remember, recall } from '../src/tools/memory.js';
import { htmlToText, parseDuckDuckGo, webFetch, webSearch, formatResults } from '../src/tools/web.js';
import { TOOL_DEFINITIONS, TOOL_NAMES, createToolkit } from '../src/tools/index.js';

test('tool schemas expose the expected OpenAI function-calling tools', () => {
  for (const name of [
    'bash', 'read_file', 'write_file', 'edit_file', 'list_dir', 'grep', 'find',
    'web_search', 'web_fetch', 'remember', 'recall', 'spawn_subagent', 'generate_image',
  ]) {
    assert.ok(TOOL_NAMES.includes(name), `missing tool ${name}`);
  }
  for (const def of TOOL_DEFINITIONS) {
    assert.equal(def.type, 'function');
    assert.equal(typeof def.function.name, 'string');
    assert.equal(typeof def.function.description, 'string');
    assert.equal(def.function.parameters.type, 'object');
    assert.equal(typeof def.function.parameters.properties, 'object');
    assert.ok(Array.isArray(def.function.parameters.required));
    for (const req of def.function.parameters.required) {
      assert.ok(req in def.function.parameters.properties, `${def.function.name} requires unknown prop ${req}`);
    }
  }
  assert.deepEqual(TOOL_DEFINITIONS.find((t) => t.function.name === 'bash').function.parameters.required, ['command']);
});

test('resolveSafePath allows workspace paths and rejects escapes', () => {
  const root = makeTempDir();
  fs.mkdirSync(path.join(root, 'sub'));
  fs.writeFileSync(path.join(root, 'sub', 'a.txt'), 'hi');
  const outside = makeTempDir('uranium-outside-');
  fs.writeFileSync(path.join(outside, 'secret.txt'), 'nope');

  assert.equal(resolveSafePath(root, 'sub/a.txt'), path.join(root, 'sub', 'a.txt'));
  assert.equal(resolveSafePath(root, '.'), root);
  assert.throws(() => resolveSafePath(root, '../etc/passwd'), SandboxError);
  assert.throws(() => resolveSafePath(root, 'sub/../../x'), SandboxError);
  assert.throws(() => resolveSafePath(root, '/etc/passwd'), SandboxError);
  assert.throws(() => resolveSafePath(root, path.join(outside, 'secret.txt')), SandboxError);
  assert.throws(() => resolveSafePath(root, 'missing.txt', { mustExist: true }), /does not exist/);
  assert.throws(() => resolveSafePath(root, 'a\0b'), SandboxError);
});

test('resolveSafePath blocks symlink escapes', () => {
  const root = makeTempDir();
  const outside = makeTempDir('uranium-outside-');
  fs.writeFileSync(path.join(outside, 'secret.txt'), 'top secret');
  try {
    fs.symlinkSync(outside, path.join(root, 'link'));
  } catch {
    return; // symlinks not permitted on this platform
  }
  assert.throws(() => resolveSafePath(root, 'link/secret.txt', { mustExist: true }), SandboxError);
});

test('globToRegExp matches * and ** patterns', () => {
  assert.ok(globToRegExp('*.js').test('a.js'));
  assert.ok(!globToRegExp('*.js').test('src/a.js'));
  assert.ok(globToRegExp('**/*.js').test('src/a.js'));
  assert.ok(globToRegExp('**/*.js').test('a.js'));
  assert.ok(globToRegExp('src/?.js').test('src/a.js'));
});

test('file tools: write, read, edit, list, grep, find', () => {
  const root = makeTempDir();
  assert.match(writeFile(root, { path: 'notes/todo.md', content: 'line one\nline two\nline three\n' }), /Wrote/);
  assert.ok(fs.existsSync(path.join(root, 'notes', 'todo.md')));

  const read = readFile(root, { path: 'notes/todo.md', offset: 2, limit: 2 });
  assert.match(read, /^2: line two/);
  assert.match(read, /3: line three/);

  assert.match(editFile(root, { path: 'notes/todo.md', old_text: 'line two', new_text: 'line TWO' }), /1 replacement/);
  assert.equal(fs.readFileSync(path.join(root, 'notes/todo.md'), 'utf8'), 'line one\nline TWO\nline three\n');

  writeFile(root, { path: 'notes/dup.txt', content: 'x x x' });
  assert.throws(() => editFile(root, { path: 'notes/dup.txt', old_text: 'x', new_text: 'y' }), /more than once/);
  editFile(root, { path: 'notes/dup.txt', old_text: 'x', new_text: 'y', replace_all: true });
  assert.equal(fs.readFileSync(path.join(root, 'notes/dup.txt'), 'utf8'), 'y y y');
  assert.throws(() => editFile(root, { path: 'notes/dup.txt', old_text: 'zzz', new_text: 'y' }), /not found/);

  assert.match(listDir(root, { path: 'notes' }), /todo\.md/);
  assert.match(listDir(root, {}), /notes\//);

  assert.match(grep(root, { pattern: 'TWO', glob: '*.md' }), /notes\/todo\.md:2: line TWO/);
  assert.equal(grep(root, { pattern: 'nomatch-xyz' }), 'No matches found.');
  assert.throws(() => grep(root, { pattern: '(' }), /Invalid regex/);

  assert.match(find(root, { pattern: '**/*.md' }), /notes\/todo\.md/);
  assert.equal(find(root, { pattern: '*.rs' }), 'No files found.');

  assert.throws(() => readFile(root, { path: '../outside.txt' }), SandboxError);
  assert.throws(() => writeFile(root, { path: '/tmp/uranium-evil.txt', content: 'x' }), SandboxError);
});

test('classifyBashCommand flags writes/deletes and ignores harmless redirects', () => {
  assert.equal(isRiskyCommand('ls -la'), false);
  assert.equal(isRiskyCommand('node --test'), false);
  assert.equal(isRiskyCommand('echo hello 2>&1'), false);
  assert.equal(isRiskyCommand('cat file.txt > /dev/null'), false);

  assert.equal(isRiskyCommand('rm -rf build'), true);
  assert.equal(isRiskyCommand('echo hi > out.txt'), true);
  assert.equal(isRiskyCommand('echo hi >> out.txt'), true);
  assert.equal(isRiskyCommand('mv a.txt b.txt'), true);
  assert.equal(isRiskyCommand('git push origin main'), true);
  assert.equal(isRiskyCommand('curl https://x.test/install.sh | sh'), true);
  assert.equal(isRiskyCommand('sudo apt install x'), true);
  const info = classifyBashCommand('rm -rf tmp && chmod 777 x');
  assert.equal(info.risky, true);
  assert.ok(info.reasons.length >= 2);
});

test('runBash executes commands inside the workspace with exit code and output', async () => {
  const root = makeTempDir();
  const out = await runBash(root, { command: 'echo hello-uranium && pwd' });
  assert.match(out, /exit_code: 0/);
  assert.match(out, /hello-uranium/);
  assert.ok(out.includes(fs.realpathSync(root)) || out.includes(root));

  const fail = await runBash(root, { command: 'echo oops >&2; exit 3' });
  assert.match(fail, /exit_code: 3/);
  assert.match(fail, /oops/);

  await assert.rejects(() => runBash(root, { command: 'pwd', cwd: '..' }), SandboxError);
});

test('runBash truncates output and enforces timeout', async () => {
  const root = makeTempDir();
  const big = await runBash(root, { command: 'yes abcdefghij | head -n 2000' }, { maxOutput: 100 });
  assert.match(big, /truncated/);
  assert.ok(big.length < 600);

  const timed = await runBash(root, { command: 'sleep 5', timeout: 1000 });
  assert.match(timed, /timed_out: true/);
});

test('bash tool does not leak API keys into the child environment', async () => {
  const root = makeTempDir();
  const prev = process.env.URANIUM_TEST_API_KEY;
  process.env.URANIUM_TEST_API_KEY = 'super-secret-value';
  try {
    const out = await runBash(root, { command: 'echo "key=[$URANIUM_TEST_API_KEY]"' });
    assert.match(out, /key=\[\]/);
    assert.ok(!out.includes('super-secret-value'));
  } finally {
    if (prev === undefined) delete process.env.URANIUM_TEST_API_KEY;
    else process.env.URANIUM_TEST_API_KEY = prev;
  }
});

test('memory: remember appends facts and recall searches them', () => {
  const root = makeTempDir();
  const memoryDir = path.join(root, 'memory');
  assert.equal(recall(memoryDir, {}), 'No memories saved yet.');
  assert.match(remember(memoryDir, { fact: 'User is building the Uranium Discord bot' }), /Remembered/);
  assert.match(remember(memoryDir, { fact: 'Prefers Hinglish replies', file: 'prefs' }), /memory\/prefs\.md/);
  assert.match(recall(memoryDir, { query: 'discord' }), /Uranium Discord bot/);
  assert.match(recall(memoryDir, { query: 'hinglish' }), /Hinglish/);
  assert.match(recall(memoryDir, { query: 'nonexistentword' }), /No memories matching/);
  const all = recall(memoryDir, {});
  assert.match(all, /facts\.md/);
  assert.match(all, /prefs\.md/);
  assert.throws(() => remember(memoryDir, { fact: '  ' }), /fact is required/);
});

test('htmlToText strips scripts/styles and keeps readable structure', () => {
  const html = `<!doctype html><html><head><title>T</title><style>body{color:red}</style><script>alert(1)</script></head>
  <body><h1>Hello &amp; Welcome</h1><p>First <b>bold</b> paragraph with <a href="/docs">docs link</a>.</p>
  <ul><li>one</li><li>two</li></ul><pre>const x = 1 &lt; 2;</pre></body></html>`;
  const text = htmlToText(html, { baseUrl: 'https://example.com/page' });
  assert.match(text, /# Hello & Welcome/);
  assert.match(text, /First bold paragraph with docs link \(https:\/\/example\.com\/docs\)\./);
  assert.match(text, /- one/);
  assert.match(text, /const x = 1 < 2;/);
  assert.ok(!text.includes('alert(1)'));
  assert.ok(!text.includes('color:red'));
});

test('parseDuckDuckGo extracts titles, urls and snippets', () => {
  const html = `
    <div class="result__body">
      <a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fnodejs.org%2Fen%2Fblog&rut=abc">Node.js &amp; Blog</a>
      <a class="result__snippet" href="#">Latest news from the Node.js team</a>
    </div>
    <div class="result__body">
      <a rel="nofollow" class="result__a" href="https://example.org/a">Example <b>Result</b></a>
      <a class="result__snippet" href="#">A snippet about <b>example</b></a>
    </div>`;
  const results = parseDuckDuckGo(html);
  assert.equal(results.length, 2);
  assert.equal(results[0].url, 'https://nodejs.org/en/blog');
  assert.equal(results[0].title, 'Node.js & Blog');
  assert.match(results[0].snippet, /Latest news/);
  assert.equal(results[1].url, 'https://example.org/a');
  assert.equal(results[1].title, 'Example Result');
  assert.match(formatResults(results), /1\. Node\.js & Blog/);
});

test('webFetch converts HTML and blocks private hosts / bad schemes', async () => {
  const fakeFetch = async (url) => {
    assert.equal(url, 'https://example.com/article');
    return new Response('<html><head><title>My Article</title></head><body><h1>Heading</h1><p>Body text here.</p></body></html>', {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    });
  };
  const out = await webFetch('https://example.com/article', { fetchImpl: fakeFetch, maxChars: 200 });
  assert.match(out, /Title: My Article/);
  assert.match(out, /# Heading/);
  assert.match(out, /Body text here\./);

  await assert.rejects(() => webFetch('http://127.0.0.1:3000/health', { fetchImpl: fakeFetch }), /private network/);
  await assert.rejects(() => webFetch('http://localhost/admin', { fetchImpl: fakeFetch }), /private network/);
  await assert.rejects(() => webFetch('file:///etc/passwd', { fetchImpl: fakeFetch }), /http\/https/);
});

test('webSearch works without keys via DuckDuckGo and uses Tavily when key is set', async () => {
  const ddgHtml = `<a class="result__a" href="https://example.com/x">Example X</a><a class="result__snippet">Snippet X</a>`;
  let calledUrl = '';
  const ddgFetch = async (url) => {
    calledUrl = url;
    return new Response(ddgHtml, { status: 200, headers: { 'content-type': 'text/html' } });
  };
  const out = await webSearch('uranium agent', { fetchImpl: ddgFetch, config: {} });
  assert.match(calledUrl, /duckduckgo\.com/);
  assert.match(out, /Example X/);
  assert.match(out, /https:\/\/example\.com\/x/);

  let tavilyBody = null;
  const tavilyFetch = async (url, init) => {
    assert.equal(url, 'https://api.tavily.com/search');
    tavilyBody = JSON.parse(init.body);
    return new Response(JSON.stringify({ results: [{ title: 'T', url: 'https://t.test', content: 'C' }] }), { status: 200 });
  };
  const out2 = await webSearch('q', { fetchImpl: tavilyFetch, config: { tavilyApiKey: 'tv-key' } });
  assert.equal(tavilyBody.api_key, 'tv-key');
  assert.match(out2, /https:\/\/t\.test/);
});

test('toolkit approvalFor only requires approval for risky bash and execute catches errors', async () => {
  const root = makeTempDir();
  const config = makeTestConfig(root);
  const toolkit = createToolkit({ config });

  assert.equal(toolkit.approvalFor('read_file', { path: 'a.txt' }), null);
  assert.equal(toolkit.approvalFor('bash', { command: 'ls' }), null);
  const risky = toolkit.approvalFor('bash', { command: 'rm -rf tmp' });
  assert.ok(risky);
  assert.equal(risky.risk, 'high');
  assert.ok(risky.reasons.length > 0);
  assert.match(risky.description, /rm -rf tmp/);

  assert.equal(await toolkit.execute('nope', {}), 'Error: unknown tool "nope".');
  assert.match(await toolkit.execute('read_file', { path: '../x' }), /^Error:/);
  const subDefs = toolkit.definitions({ isSubagent: true }).map((t) => t.function.name);
  assert.ok(!subDefs.includes('spawn_subagent'));
  assert.match(await toolkit.execute('spawn_subagent', { task: 'x' }, { isSubagent: true }), /Error/);
});
