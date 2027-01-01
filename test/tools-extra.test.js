import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { makeTempDir, makeTestConfig, makeMockProvider, toolCall, textMessage } from './helpers.js';
import { createToolkit, TOOL_NAMES, TOOL_DEFINITIONS } from '../src/tools/index.js';
import { rememberFact, recallFacts, updateProfile, readMemoryIndex } from '../src/tools/memory-wiki.js';
import { todoWrite, todoRead } from '../src/tools/todo.js';
import { listSkills, loadSkill } from '../src/tools/skills.js';
import {
  githubListRepos,
  githubReadFile,
  githubWriteFile,
  githubListCommits,
} from '../src/tools/github.js';
import { httpRequest } from '../src/tools/http.js';
import { createDocument } from '../src/tools/documents.js';
import { generateImage } from '../src/tools/image.js';
import { textToSpeech } from '../src/tools/tts.js';
import { readPdf, extractText } from '../src/tools/pdf.js';
import { buildSystemPrompt } from '../src/prompt.js';
import { SessionStore } from '../src/sessions.js';
import { createAgent } from '../src/agent.js';
import { isPrivateHost } from '../src/tools/net-guard.js';

function newConfig(env = {}) {
  const root = makeTempDir('maxai-test-');
  const config = makeTestConfig(root, env);
  return { root, config };
}

test('new tools are registered with valid OpenAI schemas', () => {
  for (const name of [
    'remember_fact', 'recall_facts', 'update_profile', 'read_memory_index',
    'todo_write', 'todo_read', 'text_to_speech', 'create_document',
    'read_pdf', 'extract_text', 'delete_file', 'list_skills', 'load_skill',
    'github_list_repos', 'github_read_file', 'github_write_file', 'github_list_commits',
    'http_request',
  ]) {
    assert.ok(TOOL_NAMES.includes(name), `missing tool ${name}`);
  }
  for (const def of TOOL_DEFINITIONS) {
    assert.equal(def.type, 'function');
    assert.equal(typeof def.function.description, 'string');
    assert.equal(def.function.parameters.type, 'object');
    for (const req of def.function.parameters.required) {
      assert.ok(req in def.function.parameters.properties, `${def.function.name} requires unknown prop ${req}`);
    }
  }
});

test('memory wiki: remember_fact, recall_facts, update_profile and read_memory_index', () => {
  const { config } = newConfig();
  const dir = config.memoryDir;

  assert.match(rememberFact(dir, { fact: 'User builds Discord bots', topic: 'projects' }), /memory\/topics\/projects\.md/);
  assert.match(rememberFact(dir, { fact: 'Prefers dark mode dashboards' }), /memory\/topics\/general\.md/);
  assert.ok(fs.existsSync(path.join(dir, 'topics', 'projects.md')));

  updateProfile(dir, { target: 'profile', content: 'Name: Rocks' });
  updateProfile(dir, { target: 'preferences', content: 'Reply in Hinglish' });
  updateProfile(dir, { target: 'topic', topic: 'goals', content: 'Ship Max AI' });
  assert.match(fs.readFileSync(path.join(dir, 'profile.md'), 'utf8'), /Name: Rocks/);
  assert.match(fs.readFileSync(path.join(dir, 'preferences.md'), 'utf8'), /Hinglish/);
  assert.match(fs.readFileSync(path.join(dir, 'topics', 'goals.md'), 'utf8'), /Ship Max AI/);

  assert.match(recallFacts(dir, { query: 'discord' }), /Discord bots/);
  assert.match(recallFacts(dir, { query: 'hinglish' }), /Reply in Hinglish/);
  assert.match(recallFacts(dir, { query: 'nothingmatches' }), /No memory matches/);
  assert.match(readMemoryIndex(dir), /profile\.md/);
  assert.match(readMemoryIndex(dir), /topics\/projects\.md/);

  updateProfile(dir, { target: 'profile', content: 'Name: Rocks', mode: 'replace' });
  assert.equal(fs.readFileSync(path.join(dir, 'profile.md'), 'utf8').trim().split('\n')[0], '# Profile');
  assert.throws(() => rememberFact(dir, { fact: '  ' }), /fact is required/);
  assert.throws(() => rememberFact(dir, { fact: 'x', topic: '../evil' }), /topic must be/);
  assert.throws(() => updateProfile(dir, { target: 'nope', content: 'x' }), /target must be/);
});

test('todo tools persist on the session and are saved with it', async () => {
  const { root } = newConfig();
  const config = makeTestConfig(root);
  const session = { id: 's-test', messages: [], todos: [] };
  assert.match(todoWrite(config, session, { todos: [
    { content: 'Research', status: 'completed' },
    { content: 'Write code', status: 'in_progress' },
  ] }), /1\/2 done/);
  assert.equal(session.todos.length, 2);
  assert.match(todoRead(config, session), /\[~\] Write code/);
  assert.throws(() => todoWrite(config, session, { todos: [{ content: 'x', status: 'bogus' }] }), /status must be/);
  assert.throws(() => todoWrite(config, session, { todos: 'nope' }), /array/);

  // Through the agent loop, todos are stored on the persisted session.
  const store = new SessionStore(config.sessionsDir);
  const provider = makeMockProvider([
    toolCall('todo_write', { todos: [{ content: 'Step one', status: 'pending' }] }),
    toolCall('todo_read', {}),
    textMessage('Plan ready.'),
  ]);
  const agent = createAgent({ config, provider, store });
  const res = await agent.run(null, 'plan this');
  assert.equal(res.status, 'done');
  assert.equal(store.get(res.sessionId).todos[0].content, 'Step one');
  const toolMsgs = res.session.messages.filter((m) => m.role === 'tool');
  assert.match(toolMsgs[1].content, /Step one/);
});

test('skills: list and load SKILL.md, reject bad names', () => {
  const { root } = newConfig();
  const skillsDir = path.join(root, 'skills');
  fs.mkdirSync(path.join(skillsDir, 'demo-skill'), { recursive: true });
  fs.writeFileSync(path.join(skillsDir, 'demo-skill', 'SKILL.md'), '# Demo Skill\n\nDoes demo things.\n\n## Steps\n1. Do it.\n');
  fs.mkdirSync(path.join(skillsDir, 'empty-dir'), { recursive: true });

  const listed = listSkills(skillsDir);
  assert.match(listed, /demo-skill/);
  assert.match(listed, /Demo Skill/);
  assert.ok(!listed.includes('empty-dir'));

  const loaded = loadSkill(skillsDir, { name: 'demo-skill' });
  assert.match(loaded, /## Steps/);
  assert.throws(() => loadSkill(skillsDir, { name: '../etc' }), /Invalid skill name/);
  assert.throws(() => loadSkill(skillsDir, { name: 'missing' }), /not found/);
  assert.equal(listSkills(path.join(root, 'nope')), 'No skills folder found. Create ./skills/<name>/SKILL.md to add one.');

  // Shipped example skills exist in the repo.
  for (const name of ['pdf-report', 'code-review', 'research-brief']) {
    assert.ok(fs.existsSync(path.join(process.cwd(), 'skills', name, 'SKILL.md')), `missing shipped skill ${name}`);
  }
});

test('github tools: clear error without token, REST calls with mocked fetch', async () => {
  const { config } = newConfig();
  await assert.rejects(() => githubListRepos(config, { fetchImpl: async () => { throw new Error('should not fetch'); } }), /GITHUB_TOKEN is not configured/);

  const withToken = makeTestConfig(makeTempDir(), { GITHUB_TOKEN: 'ghp_testtoken' });
  const calls = [];
  const fakeFetch = async (url, init = {}) => {
    calls.push({ url, init });
    if (url.includes('/user/repos')) {
      return new Response(JSON.stringify([{ full_name: 'me/repo', private: false, description: 'demo', default_branch: 'main' }]), { status: 200 });
    }
    if (url.includes('/contents/') && (!init.method || init.method === 'GET')) {
      return new Response(JSON.stringify({ type: 'file', encoding: 'base64', sha: 'abc123', content: Buffer.from('hello github').toString('base64') }), { status: 200 });
    }
    if (url.includes('/contents/') && init.method === 'PUT') {
      return new Response(JSON.stringify({ commit: { sha: 'deadbeef', html_url: 'https://github.com/me/repo/commit/deadbeef' } }), { status: 200 });
    }
    if (url.includes('/commits')) {
      return new Response(JSON.stringify([{ sha: '1234567890abcdef', commit: { message: 'Initial commit', author: { name: 'Rocks' } } }]), { status: 200 });
    }
    return new Response(JSON.stringify({ message: 'not found' }), { status: 404 });
  };

  assert.match(await githubListRepos(withToken, { fetchImpl: fakeFetch }), /me\/repo/);
  assert.match(await githubReadFile(withToken, { repo: 'me/repo', path: 'README.md', fetchImpl: fakeFetch }), /hello github/);
  const written = await githubWriteFile(withToken, { repo: 'me/repo', path: 'docs/new.md', content: 'fresh', message: 'Add docs', branch: 'main', fetchImpl: fakeFetch });
  assert.match(written, /deadbeef/);
  const put = calls.find((c) => c.init.method === 'PUT');
  const body = JSON.parse(put.init.body);
  assert.equal(body.message, 'Add docs');
  assert.equal(Buffer.from(body.content, 'base64').toString('utf8'), 'fresh');
  assert.equal(body.branch, 'main');
  assert.match(put.init.headers.Authorization, /^Bearer ghp_testtoken$/);
  assert.match(await githubListCommits(withToken, { repo: 'me/repo', fetchImpl: fakeFetch }), /Initial commit/);

  await assert.rejects(() => githubReadFile(withToken, { repo: 'bad repo', path: 'x', fetchImpl: fakeFetch }), /owner\/name/);
  await assert.rejects(() => githubReadFile(withToken, { repo: 'me/repo', path: '../x', fetchImpl: fakeFetch }), /must not contain/);
});

test('http_request blocks SSRF targets and supports GET/POST with mocked fetch', async () => {
  for (const host of ['localhost', '127.0.0.1', '10.0.0.5', '192.168.1.10', '169.254.169.254', '172.16.0.1', '::1', 'metadata.google.internal', 'foo.local']) {
    assert.equal(isPrivateHost(host), true, `${host} should be blocked`);
  }
  assert.equal(isPrivateHost('example.com'), false);

  for (const url of ['http://127.0.0.1:3000/health', 'http://localhost/admin', 'http://169.254.169.254/latest/meta-data', 'http://[::1]/', 'file:///etc/passwd']) {
    await assert.rejects(() => httpRequest({ url }, { fetchImpl: async () => { throw new Error('should not fetch'); } }), /private network|http\/https/);
  }

  let seen = null;
  const fakeFetch = async (url, init) => {
    seen = { url, init };
    return new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const got = await httpRequest({ url: 'https://example.com/api' }, { fetchImpl: fakeFetch });
  assert.match(got, /HTTP 200/);
  assert.match(got, /"ok":true/);
  assert.equal(seen.init.method, 'GET');

  const posted = await httpRequest({ url: 'https://example.com/api', method: 'POST', body: { a: 1 } }, { fetchImpl: fakeFetch });
  assert.match(posted, /HTTP 200/);
  assert.equal(seen.init.method, 'POST');
  assert.equal(seen.init.body, '{"a":1}');
  assert.equal(seen.init.headers['Content-Type'], 'application/json');
  assert.equal(seen.init.redirect, 'manual');

  // Redirect to a private address is blocked.
  const redirectFetch = async () => new Response('', { status: 302, headers: { location: 'http://127.0.0.1/secret' } });
  await assert.rejects(() => httpRequest({ url: 'https://example.com/' }, { fetchImpl: redirectFetch }), /private network/);

  // approval guard: non-GET needs approval, GET does not.
  const { config } = newConfig();
  const toolkit = createToolkit({ config });
  assert.equal(toolkit.approvalFor('http_request', { url: 'https://example.com', method: 'GET' }), null);
  assert.ok(toolkit.approvalFor('http_request', { url: 'https://example.com', method: 'POST' }));
  assert.ok(toolkit.approvalFor('github_write_file', { repo: 'a/b', path: 'x', message: 'm' }));
  assert.ok(toolkit.approvalFor('delete_file', { path: 'old.txt' }));
  assert.ok(toolkit.approvalFor('bash', { command: 'rm -rf x' }));
  assert.equal(toolkit.approvalFor('remember_fact', { fact: 'x' }), null);
});

test('create_document creates valid PDF, DOCX, XLSX and MD files', async () => {
  const { config } = newConfig();
  const pdfOut = createDocument({ format: 'pdf', filename: 'report.pdf', title: 'Max AI Report', content: '# Heading\n\nHello world from Max AI.\n- point one\n- point two' }, { config });
  assert.match(pdfOut, /generated\/report\.pdf/);
  const pdfPath = path.join(config.generatedDir, 'report.pdf');
  const pdfBuf = fs.readFileSync(pdfPath);
  assert.equal(pdfBuf.subarray(0, 5).toString('ascii'), '%PDF-');
  assert.match(pdfBuf.toString('latin1'), /%%EOF/);
  assert.match(readPdf(config.workspaceRoot, { path: 'generated/report.pdf' }), /Hello world from Max AI/);

  const docxOut = createDocument({ format: 'docx', filename: 'report.docx', title: 'Doc Title', content: '# Section\n\nBody text' }, { config });
  assert.match(docxOut, /generated\/report\.docx/);
  const docxBuf = fs.readFileSync(path.join(config.generatedDir, 'report.docx'));
  assert.equal(docxBuf.subarray(0, 2).toString('ascii'), 'PK');
  assert.ok(docxBuf.includes(Buffer.from('word/document.xml')));

  const xlsxOut = createDocument({ format: 'xlsx', filename: 'data.xlsx', sheets: [{ name: 'Sales', rows: [['Name', 'Qty'], ['Pen', 3], ['Book', 12]] }] }, { config });
  assert.match(xlsxOut, /generated\/data\.xlsx/);
  const xlsxBuf = fs.readFileSync(path.join(config.generatedDir, 'data.xlsx'));
  assert.equal(xlsxBuf.subarray(0, 2).toString('ascii'), 'PK');
  assert.ok(xlsxBuf.includes(Buffer.from('xl/workbook.xml')));

  const mdOut = createDocument({ format: 'md', filename: 'notes.md', title: 'Notes', content: 'Some **markdown**' }, { config });
  assert.match(mdOut, /generated\/notes\.md/);
  assert.match(fs.readFileSync(path.join(config.generatedDir, 'notes.md'), 'utf8'), /# Notes/);

  // Verify archives are structurally valid and content round-trips if unzip is available.
  let hasUnzip = true;
  try {
    execFileSync('unzip', ['-t', path.join(config.generatedDir, 'report.docx')], { stdio: 'pipe' });
    execFileSync('unzip', ['-t', path.join(config.generatedDir, 'data.xlsx')], { stdio: 'pipe' });
  } catch (err) {
    if (err?.code !== 'ENOENT') throw err;
    hasUnzip = false;
  }
  if (hasUnzip) {
    const docXml = execFileSync('unzip', ['-p', path.join(config.generatedDir, 'report.docx'), 'word/document.xml'], { encoding: 'utf8' });
    assert.match(docXml, /Body text/);
    const sheetXml = execFileSync('unzip', ['-p', path.join(config.generatedDir, 'data.xlsx'), 'xl/worksheets/sheet1.xml'], { encoding: 'utf8' });
    assert.match(sheetXml, /Book/);
    assert.match(sheetXml, /<v>12<\/v>/);
    const wbXml = execFileSync('unzip', ['-p', path.join(config.generatedDir, 'data.xlsx'), 'xl/workbook.xml'], { encoding: 'utf8' });
    assert.match(wbXml, /name="Sales"/);
  }

  assert.throws(() => createDocument({ format: 'exe', content: 'x' }, { config }), /format must be/);
  assert.throws(() => createDocument({ format: 'pdf' }, { config }), /content/);
  assert.match(extractText(config.workspaceRoot, { path: 'generated/notes.md' }), /markdown/);
});

test('generate_image uses Gemini key, saves PNG, and explains Grok limitation', async () => {
  const { config } = newConfig();
  const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
  let seen = null;
  const fakeFetch = async (url, init) => {
    seen = { url, init };
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: pngBytes.toString('base64') } }] } }] }), { status: 200 });
  };
  const out = await generateImage({ prompt: 'a calm robot' }, { config, fetchImpl: fakeFetch });
  assert.match(out, /generated\/image-.*\.png/);
  assert.match(seen.url, /gemini-2\.5-flash-image:generateContent/);
  assert.equal(seen.init.headers['x-goog-api-key'], 'test-gemini-key');
  assert.ok(JSON.parse(seen.init.body).contents[0].parts[0].text.includes('calm robot'));
  const saved = fs.readdirSync(config.generatedDir).find((f) => f.startsWith('image-'));
  assert.deepEqual(fs.readFileSync(path.join(config.generatedDir, saved)).subarray(0, 4), Buffer.from([0x89, 0x50, 0x4e, 0x47]));

  const grokConfig = makeTestConfig(makeTempDir(), { AI_PROVIDER: 'grok', GEMINI_API_KEY: '', GROK_API_KEY: 'xai-test' });
  await assert.rejects(() => generateImage({ prompt: 'x' }, { config: grokConfig, fetchImpl: fakeFetch }), /not supported with xAI Grok/);
});

test('text_to_speech calls Gemini TTS and saves a valid WAV', async () => {
  const { config } = newConfig();
  const pcm = Buffer.alloc(200, 1);
  let seen = null;
  const fakeFetch = async (url, init) => {
    seen = { url, init };
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;codec=pcm;rate=24000', data: pcm.toString('base64') } }] } }],
    }), { status: 200 });
  };
  const out = await textToSpeech({ text: 'Namaste, main Max AI hoon.', voice: 'Kore' }, { config, fetchImpl: fakeFetch });
  assert.match(out, /generated\/speech-.*\.wav/);
  assert.match(seen.url, /gemini-2\.5-flash-preview-tts:generateContent/);
  const body = JSON.parse(seen.init.body);
  assert.equal(body.generationConfig.responseModalities[0], 'AUDIO');
  assert.equal(body.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Kore');
  const file = fs.readdirSync(config.generatedDir).find((f) => f.startsWith('speech-'));
  const wav = fs.readFileSync(path.join(config.generatedDir, file));
  assert.equal(wav.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(wav.subarray(8, 12).toString('ascii'), 'WAVE');

  await assert.rejects(() => textToSpeech({ text: 'hi' }, { config: { ...config, geminiApiKey: '', provider: { provider: 'grok', apiKey: 'x' } }, fetchImpl: fakeFetch }), /not supported with xAI Grok/);
  await assert.rejects(() => textToSpeech({ text: '   ' }, { config, fetchImpl: fakeFetch }), /text is required/);
});

test('system prompt carries Max AI identity, dynamic context, language and safety rules', () => {
  const { config } = newConfig();
  const prompt = buildSystemPrompt(config);
  assert.match(prompt, /You are Max AI/);
  assert.match(prompt, /Hinglish/);
  assert.match(prompt, new RegExp(`Current date: \\d{4}-\\d{2}-\\d{2}`));
  assert.match(prompt, /Current time \(UTC\): \d{2}:\d{2}:\d{2}/);
  assert.ok(prompt.includes(config.workspaceRoot));
  assert.match(prompt, /Check memory first/i);
  assert.match(prompt, /todo_write/);
  assert.match(prompt, /Never fabricate/);
  assert.match(prompt, /Never reveal secrets/);
  assert.match(prompt, /credential/i);
  assert.match(prompt, /offensive security/i);
  assert.match(prompt, /multi-account|credit farming/i);
  assert.match(prompt, /what you did and what you did NOT do/i);
  assert.match(prompt, /Ask at most one question/i);
  assert.match(prompt, /Push back/i);
  assert.ok(!/Uranium/.test(prompt));
  const sub = buildSystemPrompt(config, { isSubagent: true });
  assert.match(sub, /Subagent mode/);
});

test('branding: Max AI across package, UI pages and server', async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8'));
  assert.equal(pkg.name, 'max-ai');
  const index = fs.readFileSync(path.join(process.cwd(), 'public', 'index.html'), 'utf8');
  assert.match(index, /<title>Max AI<\/title>/);
  assert.match(index, /Message Max AI/);
  assert.ok(!index.includes('Uranium Agent'));
  const login = fs.readFileSync(path.join(process.cwd(), 'public', 'login.html'), 'utf8');
  assert.match(login, /Login — Max AI/);
  assert.ok(!login.includes('Uranium'));
  const readme = fs.readFileSync(path.join(process.cwd(), 'README.md'), 'utf8');
  assert.match(readme, /^# ⚡ Max AI/);
});

test('subagents: parallel briefs and restricted tool allowlists', async () => {
  const root = makeTempDir();
  const config = makeTestConfig(root);
  const store = new SessionStore(config.sessionsDir);
  const childCalls = [];
  let parentStep = 0;
  const provider = {
    provider: 'mock',
    model: 'mock',
    async complete(messages, options = {}) {
      const isChild = String(messages[0]?.content || '').includes('Subagent mode');
      if (isChild) {
        childCalls.push({ messages: JSON.parse(JSON.stringify(messages)), tools: options.tools || [] });
        const text = messages[messages.length - 1]?.content || '';
        await new Promise((r) => setTimeout(r, 5));
        return { message: { role: 'assistant', content: `child done: ${text.slice(0, 20)}` }, finishReason: 'stop' };
      }
      parentStep++;
      if (parentStep === 1) {
        return {
          message: {
            role: 'assistant',
            content: '',
            tool_calls: [{
              id: 'call_par',
              type: 'function',
              function: {
                name: 'spawn_subagent',
                arguments: JSON.stringify({ tasks: [
                  { task: 'Research alpha', tools: ['read_file', 'web_search'] },
                  { task: 'Research beta', tools: ['read_file'] },
                ] }),
              },
            }],
          },
          finishReason: 'tool_calls',
        };
      }
      return { message: { role: 'assistant', content: 'Both done.' }, finishReason: 'stop' };
    },
  };
  const agent = createAgent({ config, provider, store });
  const res = await agent.run(null, 'run two research tasks');
  assert.equal(res.status, 'done');
  assert.equal(res.reply, 'Both done.');
  assert.equal(childCalls.length, 2);
  const toolNames = childCalls.map((c) => c.tools.map((t) => t.function.name));
  assert.deepEqual(toolNames[0].sort(), ['read_file', 'web_search']);
  assert.deepEqual(toolNames[1], ['read_file']);
  const parentTool = res.session.messages.find((m) => m.role === 'tool');
  assert.match(parentTool.content, /Subagent 1/);
  assert.match(parentTool.content, /Subagent 2/);

  const tooMany = await agent.runSubagent({ tasks: Array.from({ length: 5 }, (_, i) => ({ task: `t${i}` })) });
  assert.match(tooMany, /at most 4/);
});

test('new tools emit tool_start/tool_end SSE events through the agent loop', async () => {
  const root = makeTempDir();
  const config = makeTestConfig(root);
  const store = new SessionStore(config.sessionsDir);
  const provider = makeMockProvider([
    toolCall('remember_fact', { fact: 'Likes concise replies', topic: 'prefs' }),
    toolCall('create_document', { format: 'md', filename: 'hello.md', content: 'hi' }),
    textMessage('Saved.'),
  ]);
  const agent = createAgent({ config, provider, store });
  const events = [];
  const res = await agent.run(null, 'remember and write', { onEvent: (e) => events.push(e) });
  assert.equal(res.status, 'done');
  const starts = events.filter((e) => e.type === 'tool_start').map((e) => e.name);
  assert.deepEqual(starts, ['remember_fact', 'create_document']);
  const ends = events.filter((e) => e.type === 'tool_end');
  assert.equal(ends.length, 2);
  assert.ok(ends.every((e) => e.ok === true));
});
