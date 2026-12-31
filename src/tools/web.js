// web_search (DuckDuckGo HTML for free, Brave/Tavily when keys are set) and web_fetch (HTML -> markdown-ish text).
const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 UraniumAgent/1.0';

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

function isPrivateHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (h === '::1' || h === '::' || h === '0:0:0:0:0:0:0:1') return true;
  if (h.startsWith('fe80:') || h.startsWith('fc') || h.startsWith('fd')) return true;
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h) || /^0\./.test(h)) return true;
  const m = h.match(/^172\.(\d+)\./);
  if (m && Number(m[1]) >= 16 && Number(m[1]) <= 31) return true;
  return false;
}

export async function webFetch(url, { maxChars = 12000, fetchImpl = globalThis.fetch, timeoutMs = 20000 } = {}) {
  let parsed;
  try {
    parsed = new URL(String(url));
  } catch {
    throw new Error(`Invalid URL: ${url}`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http/https URLs are allowed.');
  }
  if (isPrivateHost(parsed.hostname)) {
    throw new Error('Refusing to fetch localhost/private network addresses.');
  }

  const res = await fetchImpl(parsed.href, {
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      'User-Agent': UA,
      Accept: 'text/html,application/xhtml+xml,text/plain,application/json;q=0.9,*/*;q=0.5',
    },
  });
  if (!res.ok) throw new Error(`Fetch failed with HTTP ${res.status} ${res.statusText || ''}`.trim());

  const contentType = String(res.headers?.get?.('content-type') || '').toLowerCase();
  const raw = await res.text();
  let text;
  if (contentType.includes('application/json')) {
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
    contentType.includes('text/markdown')
  ) {
    text = contentType.includes('text/plain') ? raw : htmlToText(raw, { baseUrl: parsed.href });
  } else {
    return `Unsupported content type "${contentType}" at ${parsed.href}. Only HTML/plain text/JSON pages are supported.`;
  }

  const title = contentType.includes('text/html') ? extractTitle(raw) : '';
  const header = `URL: ${parsed.href}${title ? `\nTitle: ${title}` : ''}\n\n`;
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
    const title = decodeEntities(titleHtml.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    let snippet = '';
    const sm = tail.match(/class="[^"]*result(?:__snippet|-snippet)[^"]*"[^>]*>([\s\S]*?)<\/(?:a|td|div|span)>/i);
    if (sm) snippet = decodeEntities(sm[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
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

export function formatResults(results) {
  return results
    .map((r, i) => `${i + 1}. ${r.title}\n   ${r.url}${r.snippet ? `\n   ${r.snippet}` : ''}`)
    .join('\n\n');
}

async function searchDuckDuckGo(query, count, fetchImpl) {
  const headers = { 'User-Agent': UA, Accept: 'text/html' };
  let html = '';
  let lastErr = null;
  for (const endpoint of ['https://html.duckduckgo.com/html/', 'https://lite.duckduckgo.com/lite/']) {
    try {
      const res = await fetchImpl(`${endpoint}?q=${encodeURIComponent(query)}`, {
        headers,
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) {
        lastErr = new Error(`DuckDuckGo HTTP ${res.status}`);
        continue;
      }
      html = await res.text();
      const parsed = parseDuckDuckGo(html);
      if (parsed.length > 0) return parsed.slice(0, count);
    } catch (err) {
      lastErr = err;
    }
  }
  if (!html) throw new Error(`DuckDuckGo search failed: ${lastErr?.message || 'no response'}`);
  return [];
}

export async function webSearch(query, { count = 5, config = {}, fetchImpl = globalThis.fetch } = {}) {
  const q = String(query || '').trim();
  if (!q) throw new Error('query is required.');
  const n = Math.max(1, Math.min(Number(count) || 5, 10));

  if (config.tavilyApiKey) {
    const res = await fetchImpl('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: config.tavilyApiKey, query: q, max_results: n, search_depth: 'basic' }),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`Tavily search failed (HTTP ${res.status}).`);
    const data = await res.json();
    const results = (data.results || []).map((r) => ({ title: r.title, url: r.url, snippet: r.content }));
    return formatResults(results.slice(0, n)) || 'No results found.';
  }

  if (config.braveApiKey) {
    const res = await fetchImpl(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=${n}`, {
      headers: { Accept: 'application/json', 'X-Subscription-Token': config.braveApiKey },
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`Brave search failed (HTTP ${res.status}).`);
    const data = await res.json();
    const results = (data.web?.results || []).map((r) => ({
      title: r.title,
      url: r.url,
      snippet: decodeEntities(String(r.description || '').replace(/<[^>]+>/g, '')),
    }));
    return formatResults(results.slice(0, n)) || 'No results found.';
  }

  const results = await searchDuckDuckGo(q, n, fetchImpl);
  return results.length ? formatResults(results) : 'No results found (DuckDuckGo returned an empty page — try a different query).';
}
