import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir, makeTestConfig, makeMockProvider, toolCall, textMessage } from './helpers.js';
import { webSearch, webFetch, webNewsSearch, webImageSearch, parseBing, parseRss } from '../src/tools/web.js';
import { generateImage } from '../src/tools/image.js';
import { textToSpeech } from '../src/tools/tts.js';
import { githubReadFile, githubWriteFile } from '../src/tools/github.js';
import { buildPdf } from '../src/tools/documents.js';
import { SessionStore } from '../src/sessions.js';
import { createAgent } from '../src/agent.js';
import { createAppServer } from '../server.js';

test('webSearch falls back DDG -> Bing when DuckDuckGo is blocked', async () => {
  const bingHtml = `<ol><li class="b_algo"><h2><a href="https://nodejs.org/en/blog">Node.js Blog</a></h2><p>Latest Node.js news and releases</p></li></ol>`;
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(String(url));
    if (/duckduckgo\.com/.test(String(url))) return new Response('<html>captcha unusual traffic</html>', { status: 202 });
    if (/bing\.com/.test(String(url))) return new Response(bingHtml, { status: 200, headers: { 'content-type': 'text/html' } });
    throw new Error(`unexpected ${url}`);
  };
  const out = await webSearch('nodejs release', { fetchImpl, config: {} });
  assert.match(out, /Node\.js Blog/);
  assert.match(out, /https:\/\/nodejs\.org\/en\/blog/);
  assert.match(out, /Latest Node\.js news/);
  assert.ok(urls.some((u) => /duckduckgo\.com/.test(u)));
  assert.ok(urls.some((u) => /bing\.com/.test(u)));
});

test('webSearch falls back to Wikipedia when DDG and Bing fail', async () => {
  const fetchImpl = async (url) => {
    const u = String(url);
    if (/duckduckgo|bing\.com/.test(u)) return new Response('blocked', { status: 403 });
    if (/wikipedia\.org\/w\/api\.php/.test(u)) {
      return new Response(JSON.stringify({ query: { search: [{ title: 'JavaScript', snippet: 'A <span>programming</span> language' }] } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    throw new Error(`unexpected ${u}`);
  };
  const out = await webSearch('javascript', { fetchImpl, config: {} });
  assert.match(out, /JavaScript/);
  assert.match(out, /en\.wikipedia\.org\/wiki\/JavaScript/);
  assert.match(out, /programming language/);
});

test('webSearch honours WEB_SEARCH_PROVIDER override, site filter and max_results', async () => {
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push({ url: String(url), init });
    return new Response(JSON.stringify({ query: { search: [
      { title: 'One', snippet: 'a' },
      { title: 'Two', snippet: 'b' },
      { title: 'Three', snippet: 'c' },
    ] } }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const out = await webSearch('docs', { site: 'example.com', max_results: 2, config: { webSearchProvider: 'wikipedia' }, fetchImpl });
  assert.equal(seen.length, 1);
  assert.match(seen[0].url, /wikipedia\.org/);
  assert.match(decodeURIComponent(seen[0].url), /docs site:example\.com/);
  assert.match(out, /1\. One/);
  assert.match(out, /2\. Two/);
  assert.ok(!out.includes('Three'));

  await assert.rejects(() => webSearch('x', { config: { webSearchProvider: 'nope' }, fetchImpl }), /Unknown WEB_SEARCH_PROVIDER/);
});

test('webSearch returns helpful error when every provider fails', async () => {
  const fetchImpl = async () => new Response('blocked', { status: 403 });
  await assert.rejects(
    () => webSearch('anything', { fetchImpl, config: {} }),
    /Web search failed on all providers.*WEB_SEARCH_PROVIDER/
  );
});

test('webNewsSearch parses Bing/Google News RSS and webImageSearch parses Wikimedia', async () => {
  const rss = `<?xml version="1.0"?><rss><channel><item><title>Big News</title><link>https://news.example/a</link><description>Something happened today</description><pubDate>Fri, 01 Jan 2027 08:00:00 GMT</pubDate></item></channel></rss>`;
  const newsFetch = async (url) => {
    if (/bing\.com\/news/.test(String(url))) return new Response(rss, { status: 200, headers: { 'content-type': 'application/rss+xml' } });
    throw new Error('should not call ' + url);
  };
  const news = await webNewsSearch('big news', { fetchImpl: newsFetch, config: {} });
  assert.match(news, /Big News/);
  assert.match(news, /https:\/\/news\.example\/a/);
  assert.match(news, /Fri, 01 Jan 2027/);

  const wikiJson = { query: { pages: { '1': { title: 'File:Red apple.jpg', imageinfo: [{ thumburl: 'https://upload.example/thumb.jpg', descriptionurl: 'https://commons.example/File:Red_apple.jpg', extmetadata: { ImageDescription: { value: 'A <b>red</b> apple' } } }] } } } };
  const imgFetch = async (url) => {
    if (/commons\.wikimedia\.org/.test(String(url))) return new Response(JSON.stringify(wikiJson), { status: 200, headers: { 'content-type': 'application/json' } });
    throw new Error('should not call ' + url);
  };
  const images = await webImageSearch('red apple', { fetchImpl: imgFetch, config: {} });
  assert.match(images, /Red apple\.jpg/);
  assert.match(images, /https:\/\/upload\.example\/thumb\.jpg/);
  assert.match(images, /A red apple/);
});

test('parseBing and parseRss handle real-world markup', () => {
  const bing = parseBing('<li class="b_algo"><h2><a href="https://www.bing.com/ck/a?!&&u=a1aHR0cHM6Ly9leGFtcGxlLmNvbS9wYWdl">Example &amp; Page</a></h2><p>Nice snippet</p></li>');
  assert.equal(bing[0].url, 'https://example.com/page');
  assert.equal(bing[0].title, 'Example & Page');
  assert.equal(bing[0].snippet, 'Nice snippet');
  const items = parseRss('<rss><channel><item><title><![CDATA[Hello]]></title><link>https://example.com/1</link><description>Desc</description></item></channel></rss>');
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'Hello');
});

test('webFetch handles redirects, charset decoding, PDF extraction and size caps', async () => {
  const redirectFetch = async (url) => {
    if (String(url) === 'https://example.com/start') {
      return new Response('', { status: 302, headers: { location: 'https://example.com/final' } });
    }
    return new Response('<html><head><title>Final Page</title></head><body><p>Café</p></body></html>', {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    });
  };
  const redirected = await webFetch('https://example.com/start', { fetchImpl: redirectFetch });
  assert.match(redirected, /URL: https:\/\/example\.com\/final/);
  assert.match(redirected, /Title: Final Page/);
  assert.match(redirected, /Café/);

  const latin1 = Buffer.from('<html><body>Caf\xe9 latin1</body></html>', 'latin1');
  const charsetFetch = async () => new Response(latin1, { status: 200, headers: { 'content-type': 'text/html; charset=iso-8859-1' } });
  const decoded = await webFetch('https://example.com/latin', { fetchImpl: charsetFetch });
  assert.match(decoded, /Café latin1/);

  const pdf = buildPdf({ title: 'PDF Title', content: 'Hello from a fetched PDF' });
  const pdfFetch = async () => new Response(pdf, { status: 200, headers: { 'content-type': 'application/pdf' } });
  const pdfOut = await webFetch('https://example.com/doc.pdf', { fetchImpl: pdfFetch });
  assert.match(pdfOut, /Hello from a fetched PDF/);

  const bigFetch = async () => new Response('a'.repeat(5000), { status: 200, headers: { 'content-type': 'text/plain' } });
  const capped = await webFetch('https://example.com/big', { fetchImpl: bigFetch, maxChars: 100, maxBytes: 1000 });
  assert.match(capped, /response body was capped at 1000 bytes/);
  assert.match(capped, /truncated/);
});

test('generate_image and text_to_speech fall back to another Gemini model on 429/404', async () => {
  const root = makeTempDir('maxai-fallback-');
  const config = makeTestConfig(root);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const imageUrls = [];
  const imageFetch = async (url) => {
    imageUrls.push(String(url));
    if (imageUrls.length === 1) return new Response(JSON.stringify({ error: { message: 'quota exceeded' } }), { status: 429 });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: png.toString('base64') } }] } }] }), { status: 200 });
  };
  const imageOut = await generateImage({ prompt: 'apple' }, { config, fetchImpl: imageFetch });
  assert.match(imageOut, /gemini-3\.1-flash-image/);
  assert.equal(imageUrls.length, 2);

  const ttsUrls = [];
  const pcm = Buffer.alloc(100, 2);
  const ttsFetch = async (url) => {
    ttsUrls.push(String(url));
    if (ttsUrls.length === 1) return new Response(JSON.stringify({ error: { message: 'not found' } }), { status: 404 });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;codec=pcm;rate=24000', data: pcm.toString('base64') } }] } }] }), { status: 200 });
  };
  const ttsOut = await textToSpeech({ text: 'hello' }, { config, fetchImpl: ttsFetch });
  assert.match(ttsOut, /generated\/speech-.*\.wav/);
  assert.equal(ttsUrls.length, 2);
  assert.match(ttsUrls[1], /gemini-3\.1-flash-tts-preview/);
});

test('github_read_file works anonymously for public repos and write still needs a token', async () => {
  const root = makeTempDir('maxai-gh-');
  const config = makeTestConfig(root, { GITHUB_TOKEN: '' });
  let seenAuth = 'unset';
  const fetchImpl = async (url, init = {}) => {
    seenAuth = init.headers?.Authorization || null;
    return new Response(JSON.stringify({ type: 'file', encoding: 'base64', sha: 'abc', content: Buffer.from('public readme').toString('base64') }), { status: 200 });
  };
  const out = await githubReadFile(config, { repo: 'owner/repo', path: 'README.md', fetchImpl });
  assert.match(out, /public readme/);
  assert.equal(seenAuth, null);
  await assert.rejects(
    () => githubWriteFile(config, { repo: 'owner/repo', path: 'a.txt', content: 'x', message: 'm', fetchImpl }),
    /GITHUB_TOKEN is not configured/
  );
});

test('approval resume is single-flight, emits approval_resolved and persists cleared pending', async () => {
  const root = makeTempDir('maxai-approval-');
  const config = makeTestConfig(root);
  fs.writeFileSync(path.join(root, 'victim.txt'), 'x');
  const store = new SessionStore(config.sessionsDir);
  const provider = makeMockProvider([
    toolCall('bash', { command: 'rm -f victim.txt' }),
    textMessage('Done.'),
  ]);
  const agent = createAgent({ config, provider, store });
  const first = await agent.run(null, 'delete it');
  assert.equal(first.status, 'pending_approval');

  const events = [];
  const p1 = agent.resume(first.sessionId, { approvalId: first.approval.id, approved: true, onEvent: (e) => events.push(e) });
  const p2 = agent.resume(first.sessionId, { approvalId: first.approval.id, approved: true });
  const settled = await Promise.allSettled([p1, p2]);
  const ok = settled.filter((s) => s.status === 'fulfilled');
  const failed = settled.filter((s) => s.status === 'rejected');
  assert.equal(ok.length, 1);
  assert.equal(failed.length, 1);
  assert.match(failed[0].reason.message, /already running/);
  assert.equal(ok[0].value.status, 'done');
  assert.ok(events.some((e) => e.type === 'approval_resolved' && e.id === first.approval.id && e.approved === true));
  assert.equal(store.get(first.sessionId).pending, null);
  assert.equal(fs.existsSync(path.join(root, 'victim.txt')), false);
  // Only one tool result was produced (the action did not repeat).
  assert.equal(store.get(first.sessionId).messages.filter((m) => m.role === 'tool').length, 1);
});

async function startServer({ script = [], env = {}, files = {} } = {}) {
  const root = makeTempDir();
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  const config = makeTestConfig(root, env);
  const store = new SessionStore(config.sessionsDir);
  const provider = makeMockProvider(script);
  const agent = createAgent({ config, provider, store });
  const server = createAppServer({ config, provider, store, agent });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { root, base, provider, store, close: () => new Promise((resolve) => server.close(resolve)) };
}

function ssePost(base, pathname, body) {
  return fetch(`${base}${pathname}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify(body),
  });
}

async function readEvents(res) {
  const text = await res.text();
  return text
    .split('\n\n')
    .filter((block) => block.trim() && !block.trim().startsWith(':'))
    .map((block) => {
      const line = block.split('\n').find((l) => l.startsWith('data:'));
      return line ? JSON.parse(line.slice(5).trim()) : null;
    })
    .filter(Boolean);
}

test('server SSE approval deny cycle finishes cleanly and clears pending', async () => {
  const { base, close, root, store } = await startServer({
    script: [toolCall('bash', { command: 'rm -f keep.txt' }), textMessage('Theek hai, nahi karunga.')],
    files: { 'keep.txt': 'safe' },
  });
  try {
    const chatEvents = await readEvents(await ssePost(base, '/api/chat', { message: 'delete keep.txt' }));
    const pending = chatEvents.find((e) => e.type === 'approval_required');
    const done = chatEvents.find((e) => e.type === 'done');
    assert.ok(pending);
    assert.equal(done.status, 'pending_approval');
    const sessionId = done.sessionId;

    const denyEvents = await readEvents(await ssePost(base, '/api/approve', {
      sessionId,
      approvalId: done.approval.id,
      approved: false,
    }));
    assert.ok(denyEvents.some((e) => e.type === 'approval_resolved' && e.approved === false));
    assert.ok(denyEvents.some((e) => e.type === 'tool_start' && e.name === 'bash'));
    assert.ok(denyEvents.some((e) => e.type === 'tool_end' && e.name === 'bash' && e.ok === false));
    const finalDone = denyEvents.find((e) => e.type === 'done');
    assert.equal(finalDone.status, 'done');
    assert.equal(finalDone.approval, null);
    assert.equal(finalDone.reply, 'Theek hai, nahi karunga.');
    assert.ok(fs.existsSync(path.join(root, 'keep.txt')));
    assert.equal(store.get(sessionId).pending, null);
    const after = await (await fetch(`${base}/api/sessions/${sessionId}`)).json();
    assert.equal(after.session.pending, null);
  } finally {
    await close();
  }
});

test('server SSE approve cycle resumes, runs the tool once and emits done with approval null', async () => {
  const { base, close, root, provider } = await startServer({
    script: [toolCall('bash', { command: 'rm -f gone.txt' }), textMessage('Removed.')],
    files: { 'gone.txt': 'bye' },
  });
  try {
    const chatEvents = await readEvents(await ssePost(base, '/api/chat', { message: 'delete gone.txt' }));
    const done = chatEvents.find((e) => e.type === 'done');
    assert.equal(done.status, 'pending_approval');

    const approveEvents = await readEvents(await ssePost(base, '/api/approve', {
      sessionId: done.sessionId,
      approvalId: done.approval.id,
      approved: true,
    }));
    assert.ok(approveEvents.some((e) => e.type === 'approval_resolved' && e.approved === true));
    assert.ok(approveEvents.some((e) => e.type === 'tool_end' && e.ok === true));
    const finalDone = approveEvents.find((e) => e.type === 'done');
    assert.equal(finalDone.status, 'done');
    assert.equal(finalDone.reply, 'Removed.');
    assert.equal(finalDone.approval, null);
    assert.equal(fs.existsSync(path.join(root, 'gone.txt')), false);
    assert.equal(provider.calls.length, 2);

    const again = await ssePost(base, '/api/approve', {
      sessionId: done.sessionId,
      approvalId: done.approval.id,
      approved: true,
    });
    assert.equal(again.status, 409);
  } finally {
    await close();
  }
});
