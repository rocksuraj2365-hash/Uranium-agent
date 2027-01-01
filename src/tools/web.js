// Web tools: robust multi-provider web_search, news/image search and web_fetch.
import { isPrivateHost, assertPublicUrl, assertPublicUrlResolved } from './net-guard.js';
import { extractPdfText } from './pdf.js';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const BROWSER_HEADERS = {
  'User-Agent': UA,
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.8,*/*;q=0.5',
  'Accept-Language': 'en-US,en;q=0.9',
  'Cache-Control': 'no-cache',
  Pragma: 'no-cache',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
  'Upgrade-Insecure-Requests': '1',
};

const MAX_FETCH_BYTES = 2 * 1024 * 1024;

export function decodeEntities(input) {
  const named = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'",
    mdash: '—', ndash: '–', hellip: '…', copy: '©', reg: '®', trade: '™',
    rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', middot: '·', bull: '•',
  };
  return String(input).replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (m, code) => {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      if (Number.isFinite(n) && n > 0 && n < 0x110000) {
        try {
          return String.fromCodePoint(n);
        } catch {
          return m;
        }
      }
      return m;
    }
    return Object.prototype.hasOwnProperty.call(named, code) ? named[code] : m;
  });
}

function stripTags(html) {
  return decodeEntities(String(html || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function stripCdata(value) {
  return String(value || '').replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1').trim();
}

export function htmlToText(html, { baseUrl } = {}) {
  let s = String(html || '');
  s = s.replace(/<!--[\s\S]*?-->/g, ' ');
  s = s.replace(/<(script|style|noscript|svg|head|template|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  // links -> "text (url)"
  s = s.replace(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (m, href, text) => {
    const label = decodeEntities(text.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    let url = decodeEntities(href).trim();
    if (baseUrl && url && !/^(https?:|mailto:|#)/i.test(url)) {
      try {
        url = new URL(url, baseUrl).href;
      } catch {
        /* keep as is */
      }
    }
    if (!label) return url ? ` (${url}) ` : ' ';
    if (!url || url.startsWith('#') || url.startsWith('javascript:')) return ` ${label} `;
    if (label === url) return ` ${url} `;
    return ` ${label} (${url})`;
  });
  s = s.replace(/<img\b[^>]*alt\s*=\s*["']([^"']*)["'][^>]*>/gi, (m, alt) => (alt ? ` [image: ${alt}] ` : ' '));
  s = s.replace(/<blockquote\b[^>]*>/gi, '\n\n> ');
  s = s.replace(/<pre\b[^>]*>/gi, '\n\n```\n');
  s = s.replace(/<\/pre>/gi, '\n```\n\n');
  s = s.replace(/<tr\b[^>]*>/gi, '\n| ');
  s = s.replace(/<\/tr>/gi, ' |');
  s = s.replace(/<hr\b[^>]*>/gi, '\n\n---\n\n');
  s = s.replace(/<h([1-6])\b[^>]*>/gi, (m, n) => `\n\n${'#'.repeat(Number(n))} `);
  s = s.replace(/<\/(h[1-6]|p|div|section|article|header|footer|main|aside|tr|ul|ol|table|blockquote|pre)>/gi, '\n\n');
  s = s.replace(/<li\b[^>]*>/gi, '\n- ');
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<\/(td|th)>/gi, ' | ');
  s = s.replace(/<[^>]+>/g, ' ');
  s = decodeEntities(s);
  s = s
    .split('\n')
    .map((line) => line.replace(/[ \t\f\v\u00a0]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return s;
}

export function extractTitle(html) {
  const m = String(html || '').match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  return m ? decodeEntities(m[1]).replace(/\s+/g, ' ').trim() : '';
}

export { isPrivateHost };

function charsetFrom(contentType, bytes) {
  const fromHeader = String(contentType || '').match(/charset\s*=\s*["']?\s*([^;"'\s]+)/i);
  if (fromHeader) return fromHeader[1];
  const head = Buffer.from(bytes.subarray(0, Math.min(bytes.length, 4096))).toString('latin1');
  const meta = head.match(/<meta[^>]+charset\s*=\s*["']?\s*([a-z0-9._-]+)/i)
    || head.match(/<meta[^>]+content\s*=\s*["'][^"']*charset\s*=\s*([a-z0-9._-]+)/i);
  return meta ? meta[1] : 'utf-8';
}

export function decodeBytes(bytes, contentType = '') {
  const charset = charsetFrom(contentType, bytes);
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    try {
      return new TextDecoder('utf-8').decode(bytes);
    } catch {
      return Buffer.from(bytes).toString('latin1');
    }
  }
}

async function readResponseBytes(res, maxBytes = MAX_FETCH_BYTES) {
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const chunks = [];
    let total = 0;
    let truncated = false;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (!value) continue;
        const chunk = Buffer.from(value);
        if (total + chunk.length > maxBytes) {
          chunks.push(chunk.subarray(0, maxBytes - total));
          total = maxBytes;
          truncated = true;
          try { await reader.cancel(); } catch { /* ignore */ }
          break;
        }
        chunks.push(chunk);
        total += chunk.length;
      }
    } finally {
      try { reader.releaseLock(); } catch { /* ignore */ }
    }
    return { bytes: Buffer.concat(chunks, total), truncated };
  }
  if (typeof res.arrayBuffer === 'function') {
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > maxBytes) return { bytes: buf.subarray(0, maxBytes), truncated: true };
    return { bytes: buf, truncated: false };
  }
  const text = await res.text();
  const buf = Buffer.from(String(text), 'utf8');
  if (buf.length > maxBytes) return { bytes: buf.subarray(0, maxBytes), truncated: true };
  return { bytes: buf, truncated: false };
}

async function fetchText(url, { fetchImpl = globalThis.fetch, timeoutMs = 15000, headers = {}, method = 'GET', body, maxBytes = 1500000 } = {}) {
  const res = await fetchImpl(url, {
    method,
    body,
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
    headers: { ...BROWSER_HEADERS, ...headers },
  });
  const { bytes, truncated } = await readResponseBytes(res, maxBytes);
  return { res, text: decodeBytes(bytes, res.headers?.get?.('content-type') || ''), truncated };
}

export async function webFetch(url, { maxChars = 12000, fetchImpl = globalThis.fetch, timeoutMs = 20000, maxBytes = MAX_FETCH_BYTES } = {}) {
  let parsed = await assertPublicUrlResolved(url);
  let res = null;
  for (let hop = 0; hop <= 5; hop++) {
    res = await fetchImpl(parsed.href, {
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        ...BROWSER_HEADERS,
        Accept: 'text/html,application/xhtml+xml,application/pdf,text/plain,application/json;q=0.9,*/*;q=0.5',
      },
    });
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const location = res.headers?.get?.('location');
      if (!location) break;
      if (hop === 5) throw new Error('Too many redirects.');
      parsed = await assertPublicUrlResolved(new URL(location, parsed).href);
      continue;
    }
    break;
  }
  if (!res.ok) throw new Error(`Fetch failed with HTTP ${res.status} ${res.statusText || ''}`.trim());

  const contentType = String(res.headers?.get?.('content-type') || '').toLowerCase();
  const { bytes, truncated } = await readResponseBytes(res, maxBytes);
  const finalUrl = parsed.href;
  let title = '';
  let text;

  if (contentType.includes('application/pdf') || bytes.subarray(0, 5).toString('latin1') === '%PDF-') {
    try {
      text = extractPdfText(bytes);
    } catch (err) {
      throw new Error(`PDF fetch succeeded but text extraction failed: ${err.message}`);
    }
    if (!text) text = '(PDF contained no extractable text — it may be a scanned/image-only PDF.)';
  } else if (contentType.includes('application/json')) {
    const raw = decodeBytes(bytes, contentType);
    try {
      text = JSON.stringify(JSON.parse(raw), null, 2);
    } catch {
      text = raw;
    }
  } else if (
    !contentType ||
    contentType.includes('text/html') ||
    contentType.includes('application/xhtml') ||
    contentType.includes('text/plain') ||
    contentType.includes('text/markdown') ||
    contentType.includes('text/xml') ||
    contentType.includes('application/xml')
  ) {
    const raw = decodeBytes(bytes, contentType);
    if (contentType.includes('text/html') || contentType.includes('application/xhtml') || /<html|<body|<title/i.test(raw.slice(0, 2000))) {
      title = extractTitle(raw);
      text = htmlToText(raw, { baseUrl: finalUrl });
    } else {
      text = raw;
    }
  } else {
    return `Unsupported content type "${contentType}" at ${finalUrl}. Supported: HTML, plain text, JSON, XML and PDF.`;
  }

  const header = `URL: ${finalUrl}${title ? `\nTitle: ${title}` : ''}${truncated ? `\nNote: response body was capped at ${maxBytes} bytes` : ''}\n\n`;
  const body = text.slice(0, maxChars);
  const note = text.length > maxChars ? `\n\n... [truncated ${text.length - maxChars} chars]` : '';
  return header + body + note;
}

function cleanDdgUrl(href) {
  let href2 = decodeEntities(href).trim();
  if (href2.startsWith('//')) href2 = `https:${href2}`;
  try {
    const u = new URL(href2);
    const uddg = u.searchParams.get('uddg');
    if (uddg) return decodeURIComponent(uddg);
    return u.href;
  } catch {
    return href2;
  }
}

/** Parse DuckDuckGo HTML or Lite result pages into [{title,url,snippet}]. */
export function parseDuckDuckGo(html) {
  const clean = String(html || '').replace(/&amp;/g, '&');
  const results = [];
  const pushResult = (href, titleHtml, tail) => {
    const url = cleanDdgUrl(href);
    if (!url || !/^https?:\/\//i.test(url)) return;
    if (results.some((r) => r.url === url)) return;
    const title = stripTags(titleHtml);
    let snippet = '';
    const sm = tail.match(/class="[^"]*result(?:__snippet|-snippet)[^"]*"[^>]*>([\s\S]*?)<\/(?:a|td|div|span)>/i);
    if (sm) snippet = stripTags(sm[1]);
    if (title) results.push({ title, url, snippet });
  };

  let m;
  const richRe = /<a\b[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  while ((m = richRe.exec(clean))) {
    pushResult(m[1], m[2], clean.slice(m.index + m[0].length, m.index + m[0].length + 4000));
  }
  if (results.length === 0) {
    const liteRe = /<a\b[^>]*class="[^"]*result-link[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    while ((m = liteRe.exec(clean))) {
      pushResult(m[1], m[2], clean.slice(m.index + m[0].length, m.index + m[0].length + 4000));
    }
  }
  return results;
}

function decodeBingUrl(href) {
  let url = decodeEntities(href).trim();
  if (url.startsWith('//')) url = `https:${url}`;
  try {
    const u = new URL(url);
    if (/bing\.com$/i.test(u.hostname) && u.pathname.startsWith('/ck/a')) {
      const encoded = u.searchParams.get('u') || '';
      if (encoded.startsWith('a1')) {
        const b64 = encoded.slice(2).replace(/-/g, '+').replace(/_/g, '/');
        const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
        const decoded = Buffer.from(padded, 'base64').toString('utf8');
        if (/^https?:\/\//i.test(decoded)) return decoded;
      }
    }
  } catch {
    /* keep raw */
  }
  return url;
}

/** Parse Bing HTML search results into [{title,url,snippet}]. */
export function parseBing(html) {
  const clean = String(html || '');
  const results = [];
  const blockRe = /<li\b[^>]*class="[^"]*\bb_algo\b[^"]*"[^>]*>([\s\S]*?)<\/li>/gi;
  let m;
  while ((m = blockRe.exec(clean))) {
    const block = m[1];
    const a = block.match(/<h2\b[^>]*>\s*<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!a) continue;
    const url = decodeBingUrl(a[1]);
    if (!/^https?:\/\//i.test(url)) continue;
    if (results.some((r) => r.url === url)) continue;
    const title = stripTags(a[2]);
    const p = block.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i)
      || block.match(/<div\b[^>]*class="[^"]*b_caption[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const snippet = p ? stripTags(p[1]) : '';
    if (title) results.push({ title, url, snippet });
  }
  return results;
}

/** Parse Wikipedia API (list=search) results. */
export function parseWikipedia(data, lang = 'en') {
  const rows = data?.query?.search || [];
  return rows
    .map((r) => {
      const title = String(r.title || '').trim();
      if (!title) return null;
      return {
        title,
        url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
        snippet: stripTags(r.snippet || ''),
      };
    })
    .filter(Boolean);
}

export function formatResults(results) {
  return results
    .map((r, i) => `${i + 1}. ${r.title}\n   ${r.url}${r.snippet ? `\n   ${r.snippet}` : ''}`)
    .join('\n\n');
}

export function parseRss(xml) {
  const clean = String(xml || '');
  const items = [];
  const itemRe = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let m;
  while ((m = itemRe.exec(clean))) {
    const block = m[1];
    const pick = (tag) => {
      const r = block.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
      return r ? stripTags(stripCdata(r[1])) : '';
    };
    const title = pick('title');
    let link = pick('link');
    try {
      const u = new URL(link);
      if (/bing\.com$/i.test(u.hostname) && u.searchParams.get('url')) link = u.searchParams.get('url');
    } catch {
      /* keep raw link */
    }
    const description = pick('description');
    const pubDate = pick('pubDate');
    const source = pick('source');
    if (title && /^https?:\/\//i.test(link)) items.push({ title, url: link, snippet: description, publishedAt: pubDate, source });
  }
  return items;
}

function isChallengePage(html) {
  const s = String(html || '').slice(0, 4000).toLowerCase();
  return /captcha|anomaly|unusual traffic|verify you are human|challenge-platform|enable javascript/.test(s);
}

async function searchDuckDuckGo(query, count, fetchImpl, { region } = {}) {
  const headers = { ...BROWSER_HEADERS, Referer: 'https://duckduckgo.com/', Origin: 'https://html.duckduckgo.com' };
  const kl = region && /^[a-z]{2}-[a-z]{2}$/i.test(region) ? `&kl=${encodeURIComponent(region.toLowerCase())}` : '';
  const attempts = [
    {
      url: 'https://html.duckduckgo.com/html/',
      init: { method: 'POST', headers: { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' }, body: `q=${encodeURIComponent(query)}${kl ? `&kl=${encodeURIComponent(region.toLowerCase())}` : ''}` },
    },
    { url: `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}${kl}`, init: { method: 'GET', headers } },
    { url: `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}${kl}`, init: { method: 'GET', headers } },
  ];
  let lastErr = null;
  for (const attempt of attempts) {
    try {
      const res = await fetchImpl(attempt.url, { ...attempt.init, signal: AbortSignal.timeout(15000) });
      if (!res.ok) {
        lastErr = new Error(`HTTP ${res.status}`);
        continue;
      }
      const html = await res.text();
      const parsed = parseDuckDuckGo(html);
      if (parsed.length > 0) return parsed.slice(0, count);
      lastErr = new Error(isChallengePage(html) ? 'blocked by captcha/challenge' : 'empty results page');
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(lastErr?.message || 'no response');
}

async function searchBing(query, count, fetchImpl, { region } = {}) {
  const mkt = region && /^[a-z]{2}-[a-z]{2}$/i.test(region) ? `&setmkt=${encodeURIComponent(region)}` : '';
  const url = `https://www.bing.com/search?q=${encodeURIComponent(query)}&count=${Math.max(count, 10)}${mkt}`;
  const { res, text } = await fetchText(url, { fetchImpl, timeoutMs: 15000, headers: { Referer: 'https://www.bing.com/' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const parsed = parseBing(text);
  if (parsed.length === 0) throw new Error(isChallengePage(text) ? 'blocked by captcha/challenge' : 'empty results page');
  return parsed.slice(0, count);
}

async function searchWikipedia(query, count, fetchImpl, { lang = 'en' } = {}) {
  const url = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=${count}&format=json&utf8=1&origin=*`;
  const { res, text } = await fetchText(url, { fetchImpl, timeoutMs: 15000, headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('invalid JSON response');
  }
  const parsed = parseWikipedia(data, lang);
  if (parsed.length === 0) throw new Error('no matching articles');
  return parsed.slice(0, count);
}

async function searchBrave(query, count, fetchImpl, config) {
  const res = await fetchImpl(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${count}`, {
    headers: { Accept: 'application/json', 'X-Subscription-Token': config.braveApiKey },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return (data.web?.results || []).map((r) => ({
    title: r.title,
    url: r.url,
    snippet: stripTags(r.description || ''),
  }));
}

async function searchTavily(query, count, fetchImpl, config) {
  const res = await fetchImpl('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ api_key: config.tavilyApiKey, query, max_results: count, search_depth: 'basic' }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return (data.results || []).map((r) => ({ title: r.title, url: r.url, snippet: r.content || '' }));
}

const SEARCH_PROVIDERS = ['ddg', 'bing', 'wikipedia', 'brave', 'tavily'];

function resolveSearchProviderOrder(provider, config) {
  const forced = String(provider || '').trim().toLowerCase();
  if (forced && forced !== 'auto') {
    if (!SEARCH_PROVIDERS.includes(forced)) {
      throw new Error(`Unknown WEB_SEARCH_PROVIDER "${forced}". Use auto, ddg, bing, wikipedia, brave or tavily.`);
    }
    return [forced];
  }
  // If paid keys are explicitly configured, try them first, then fall back to free providers.
  const order = [];
  if (config.braveApiKey) order.push('brave');
  if (config.tavilyApiKey) order.push('tavily');
  for (const p of ['ddg', 'bing', 'wikipedia']) if (!order.includes(p)) order.push(p);
  return order;
}

function buildSearchQuery(query, site) {
  let q = String(query || '').trim();
  if (!q) throw new Error('query is required.');
  const s = String(site || '').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  if (s && !/\bsite:/i.test(q)) q = `${q} site:${s}`;
  return q;
}

export async function webSearch(
  query,
  { count = 5, max_results, site, region, config = {}, fetchImpl = globalThis.fetch } = {}
) {
  const q = buildSearchQuery(query, site);
  const n = Math.max(1, Math.min(Number(max_results ?? count) || 5, 10));
  const provider = config.webSearchProvider || config.env?.WEB_SEARCH_PROVIDER || 'auto';
  const order = resolveSearchProviderOrder(provider, config);
  const lang = config.webSearchLanguage || (region && /^[a-z]{2}$/i.test(region.split('-')[1] || '') ? region.split('-')[1].toLowerCase() : 'en');

  const errors = [];
  let respondedEmpty = false;
  for (const p of order) {
    try {
      let results;
      if (p === 'ddg') results = await searchDuckDuckGo(q, n, fetchImpl, { region });
      else if (p === 'bing') results = await searchBing(q, n, fetchImpl, { region });
      else if (p === 'wikipedia') results = await searchWikipedia(q, n, fetchImpl, { lang });
      else if (p === 'brave') {
        if (!config.braveApiKey) throw new Error('BRAVE_API_KEY not set');
        results = await searchBrave(q, n, fetchImpl, config);
      } else if (p === 'tavily') {
        if (!config.tavilyApiKey) throw new Error('TAVILY_API_KEY not set');
        results = await searchTavily(q, n, fetchImpl, config);
      }
      if (results && results.length) return formatResults(results.slice(0, n));
      respondedEmpty = true;
      errors.push(`${p}: no results`);
    } catch (err) {
      errors.push(`${p}: ${err?.message || err}`);
    }
  }
  if (respondedEmpty && errors.every((e) => /no results|no matching articles|empty results page/.test(e))) {
    return `No results found for "${q}". Try a different query or site filter.`;
  }
  throw new Error(
    `Web search failed on all providers (${errors.join('; ')}). Try WEB_SEARCH_PROVIDER=bing or set BRAVE_API_KEY / TAVILY_API_KEY.`
  );
}

export async function webNewsSearch(
  query,
  { count = 5, max_results, region = 'en-US', config = {}, fetchImpl = globalThis.fetch } = {}
) {
  const q = String(query || '').trim();
  if (!q) throw new Error('query is required.');
  const n = Math.max(1, Math.min(Number(max_results ?? count) || 5, 10));
  const [lang, country] = /^[a-z]{2}-[a-z]{2}$/i.test(String(region))
    ? String(region).split('-')
    : ['en', 'US'];
  const feeds = [
    `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss&count=${n}`,
    `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=${lang}-${country.toUpperCase()}&gl=${country.toUpperCase()}&ceid=${country.toUpperCase()}:${lang}`,
  ];
  const errors = [];
  for (const url of feeds) {
    try {
      const { res, text } = await fetchText(url, { fetchImpl, timeoutMs: 15000, headers: { Accept: 'application/rss+xml,application/xml,text/xml,*/*' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const items = parseRss(text);
      if (items.length) {
        return items
          .slice(0, n)
          .map((r, i) => `${i + 1}. ${r.title}${r.publishedAt ? ` (${r.publishedAt})` : ''}\n   ${r.url}${r.snippet ? `\n   ${r.snippet.slice(0, 300)}` : ''}`)
          .join('\n\n');
      }
      errors.push(`${new URL(url).hostname}: no items`);
    } catch (err) {
      errors.push(`${new URL(url).hostname}: ${err?.message || err}`);
    }
  }
  // Fallback: Wikipedia / regular web search if news feeds are blocked.
  try {
    const fallback = await webSearch(q, { count: n, region, config, fetchImpl });
    return `News feeds unavailable (${errors.join('; ')}). General web results:\n\n${fallback}`;
  } catch (err) {
    throw new Error(`News search failed (${errors.join('; ')}). ${err.message}`);
  }
}

export async function webImageSearch(
  query,
  { count = 6, max_results, config = {}, fetchImpl = globalThis.fetch } = {}
) {
  const q = String(query || '').trim();
  if (!q) throw new Error('query is required.');
  const n = Math.max(1, Math.min(Number(max_results ?? count) || 6, 12));
  const errors = [];
  // Wikimedia Commons
  try {
    const url =
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(q)}` +
      `&gsrlimit=${n}&prop=imageinfo&iiprop=url%7Cextmetadata&iiurlwidth=800&format=json&origin=*`;
    const { res, text } = await fetchText(url, { fetchImpl, timeoutMs: 15000, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = JSON.parse(text);
    const pages = Object.values(data?.query?.pages || {});
    const rows = pages
      .map((p) => {
        const info = (p.imageinfo || [])[0];
        if (!info) return null;
        const desc = stripTags(info.extmetadata?.ImageDescription?.value || '');
        return {
          title: String(p.title || '').replace(/^File:/, ''),
          url: info.thumburl || info.url,
          page: info.descriptionurl || info.url,
          snippet: desc,
        };
      })
      .filter(Boolean);
    if (rows.length) {
      return rows
        .slice(0, n)
        .map((r, i) => `${i + 1}. ${r.title}\n   ${r.url}${r.snippet ? `\n   ${r.snippet.slice(0, 240)}` : ''}`)
        .join('\n\n');
    }
    errors.push('wikimedia: no images');
  } catch (err) {
    errors.push(`wikimedia: ${err?.message || err}`);
  }
  // Openverse fallback (no key required)
  try {
    const url = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=${n}`;
    const { res, text } = await fetchText(url, { fetchImpl, timeoutMs: 15000, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = JSON.parse(text);
    const rows = (data.results || []).map((r) => ({
      title: r.title || 'Untitled',
      url: r.thumbnail || r.url,
      page: r.foreign_landing_url || r.url,
      snippet: [r.creator, r.license].filter(Boolean).join(' · '),
    }));
    if (rows.length) {
      return rows
        .slice(0, n)
        .map((r, i) => `${i + 1}. ${r.title}\n   ${r.url}${r.page && r.page !== r.url ? `\n   source: ${r.page}` : ''}${r.snippet ? `\n   ${r.snippet}` : ''}`)
        .join('\n\n');
    }
    errors.push('openverse: no images');
  } catch (err) {
    errors.push(`openverse: ${err?.message || err}`);
  }
  // Bing Images HTML fallback
  try {
    const url = `https://www.bing.com/images/search?q=${encodeURIComponent(q)}&first=1&count=${n}`;
    const { res, text } = await fetchText(url, { fetchImpl, timeoutMs: 15000, headers: { Referer: 'https://www.bing.com/images/' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rows = [];
    const seen = new Set();
    const re = /murl&quot;:&quot;(.*?)&quot;/gi;
    let m;
    while ((m = re.exec(text)) && rows.length < n) {
      const imgUrl = decodeEntities(m[1]).replace(/\\\//g, '/');
      if (!/^https?:\/\//i.test(imgUrl) || seen.has(imgUrl)) continue;
      seen.add(imgUrl);
      const around = text.slice(Math.max(0, m.index - 500), m.index + 500);
      const tm = around.match(/t&quot;:&quot;(.*?)&quot;/i);
      rows.push({ title: tm ? decodeEntities(tm[1]).slice(0, 120) : `Image result ${rows.length + 1}`, url: imgUrl });
    }
    if (rows.length) {
      return rows.map((r, i) => `${i + 1}. ${r.title}\n   ${r.url}`).join('\n\n');
    }
    errors.push('bing: no images');
  } catch (err) {
    errors.push(`bing: ${err?.message || err}`);
  }
  throw new Error(`Image search failed on all providers (${errors.join('; ')}).`);
}
