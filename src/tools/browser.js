// Headless browser screenshots: open a hosted site/game or public URL, optionally
// play/interact with it, and save PNG screenshots under generated/ so the chat UI
// can show them inline without any download.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { assertPublicUrlResolved } from './net-guard.js';
import { validateSlug } from '../hosting.js';

const fn = (name, description, properties = {}, required = []) => ({
  type: 'function',
  function: { name, description, parameters: { type: 'object', properties, required } },
});

export const BROWSER_TOOL_DEFINITIONS = [
  fn(
    'browser_screenshot',
    'Open a live website/game in a real headless Chromium browser, optionally click/type/press keys to play or interact, and save PNG screenshots under generated/. The screenshots are shown INLINE in the chat automatically (no download needed). Use this after host_site/create_3d_game or whenever the user asks for a screenshot/preview of a URL, hosted site or HTML file. For games pass play:true (or custom steps) to capture start + gameplay screenshots; for pages use full_page:true for a full-page shot. Also returns console errors so you can fix broken pages.',
    {
      url: { type: 'string', description: 'Public http(s) URL to open. Internal localhost URLs are only allowed for /sites/<slug>/ pages.' },
      site: { type: 'string', description: 'Hosted site or game slug (from host_site/create_3d_game). Automatically opens the local hosted URL.' },
      path: { type: 'string', description: 'Workspace-relative HTML file to open (e.g. "generated/my-site/index.html").' },
      width: { type: 'integer', description: 'Viewport width in px (default 1280).' },
      height: { type: 'integer', description: 'Viewport height in px (default 800).' },
      wait_ms: { type: 'integer', description: 'Extra wait after page load before the first screenshot in ms (default 1200).' },
      full_page: { type: 'boolean', description: 'Capture the full scrollable page height (default false).' },
      count: { type: 'integer', description: 'How many screenshots to take when no custom steps are given (default 1, max 6).' },
      format: { type: 'string', description: 'Screenshot format: jpeg (default, faster) or png.' },
      play: { type: 'boolean', description: 'Gameplay mode: wait for load, click the canvas, hold WASD + jump, and capture 3 screenshots (start, action, gameplay).' },
      steps: {
        type: 'array',
        description: 'Optional action sequence, executed in order. Example for a game: [{"type":"wait","ms":1500},{"type":"screenshot","name":"start"},{"type":"click","x":640,"y":400},{"type":"key","key":"KeyW","duration_ms":700},{"type":"key","key":"Space"},{"type":"wait","ms":700},{"type":"screenshot","name":"action"}]. Supported types: wait, screenshot, click, key, press, type, move, scroll, wait_for.',
        items: {
          type: 'object',
          properties: {
            type: { type: 'string', enum: ['wait', 'screenshot', 'click', 'key', 'press', 'type', 'move', 'scroll', 'wait_for'] },
            ms: { type: 'integer' },
            name: { type: 'string' },
            selector: { type: 'string' },
            x: { type: 'number' },
            y: { type: 'number' },
            key: { type: 'string' },
            duration_ms: { type: 'integer' },
            text: { type: 'string' },
            dy: { type: 'number' },
            timeout_ms: { type: 'integer' },
            full_page: { type: 'boolean' },
          },
          required: ['type'],
        },
      },
    },
    []
  ),
];

function safeFilePart(value, fallback = 'site') {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || fallback;
}

function clampInt(value, fallback, min, max) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

/** Resolve and validate the page target (hosted slug, workspace HTML file or public URL). */
export async function resolveBrowserTarget(args = {}, { config, env = config?.env || process.env } = {}) {
  if (args.site) {
    const slug = validateSlug(String(args.site));
    const port = String(env.PORT || 3000);
    return { url: `http://127.0.0.1:${port}/sites/${slug}/`, kind: 'hosted-site', label: slug };
  }
  if (args.path) {
    const root = config?.workspaceRoot || process.cwd();
    const abs = path.resolve(root, String(args.path));
    if (abs !== root && !abs.startsWith(root + path.sep)) {
      throw new Error('path must stay inside the workspace.');
    }
    if (!/\.(html?|htm)$/i.test(abs)) throw new Error('path must point to an .html file.');
    if (!fs.existsSync(abs)) throw new Error(`HTML file not found: ${args.path}`);
    return { url: pathToFileURL(abs).href, kind: 'workspace-file', label: path.basename(abs) };
  }
  if (args.url) {
    let parsed;
    try {
      parsed = new URL(String(args.url));
    } catch {
      throw new Error(`Invalid URL: ${args.url}`);
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Only http/https URLs are allowed.');
    }
    const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    const localHost = host === 'localhost' || host === '127.0.0.1' || host === '::1';
    if (localHost) {
      const port = String(env.PORT || 3000);
      if (String(parsed.port || (parsed.protocol === 'https:' ? '443' : '80')) !== port || !/^\/sites\/[a-z0-9][a-z0-9-]{1,47}\//.test(parsed.pathname)) {
        throw new Error('Localhost URLs are only allowed for hosted /sites/<slug>/ pages. Use the site parameter for hosted sites.');
      }
      return { url: parsed.toString(), kind: 'hosted-site', label: parsed.pathname.split('/')[2] || 'site' };
    }
    const safe = await assertPublicUrlResolved(parsed.toString());
    return { url: safe.toString(), kind: 'public-url', label: safe.hostname };
  }
  throw new Error('Provide url, site (hosted slug), or path (workspace HTML file).');
}

export function buildDefaultPlaySteps({ width = 400, height = 250, waitMs = 800 } = {}) {
  const cx = Math.round(width / 2);
  const cy = Math.round(height / 2);
  return [
    { type: 'wait', ms: waitMs },
    { type: 'screenshot', name: 'start' },
    { type: 'click', selector: '#playBtn', x: cx, y: Math.round(height * 0.56) },
    { type: 'key', key: 'KeyW', duration_ms: 550 },
    { type: 'key', key: 'Space', duration_ms: 120 },
    { type: 'wait', ms: 550 },
    { type: 'screenshot', name: 'gameplay' },
  ];
}

function normalizeKey(key) {
  const raw = String(key || '').trim();
  if (!raw) return 'Space';
  if (raw.length === 1 && /[a-z]/i.test(raw)) return `Key${raw.toUpperCase()}`;
  if (raw.length === 1 && /[0-9]/.test(raw)) return `Digit${raw}`;
  if (raw === ' ' || raw.toLowerCase() === 'space' || raw.toLowerCase() === 'spacebar') return 'Space';
  if (raw.toLowerCase() === 'enter' || raw.toLowerCase() === 'return') return 'Enter';
  if (raw.toLowerCase() === 'esc' || raw.toLowerCase() === 'escape') return 'Escape';
  if (raw.toLowerCase() === 'up') return 'ArrowUp';
  if (raw.toLowerCase() === 'down') return 'ArrowDown';
  if (raw.toLowerCase() === 'left') return 'ArrowLeft';
  if (raw.toLowerCase() === 'right') return 'ArrowRight';
  if (raw.toLowerCase() === 'shift') return 'ShiftLeft';
  if (raw.toLowerCase() === 'ctrl' || raw.toLowerCase() === 'control') return 'ControlLeft';
  return raw;
}

export function findChromiumPath(env = process.env) {
  const candidates = [
    env.CHROMIUM_PATH,
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/snap/bin/chromium',
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      /* ignore */
    }
  }
  return null;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, Number(ms) || 0)));
}

async function captureOne(page, { config, label, index, name, fullPage, format = 'png' }) {
  fs.mkdirSync(config.generatedDir, { recursive: true });
  const jpeg = String(format).toLowerCase() === 'jpeg' || String(format).toLowerCase() === 'jpg';
  const ext = jpeg ? 'jpg' : 'png';
  const suffix = name ? `-${safeFilePart(name, 'shot')}` : '';
  const base = `screenshot-${safeFilePart(label)}-${Date.now()}-${index}${suffix}.${ext}`;
  const outPath = path.join(config.generatedDir, base);
  const opts = {
    path: outPath,
    fullPage: Boolean(fullPage),
    captureBeyondViewport: Boolean(fullPage),
    optimizeForSpeed: true,
  };
  if (jpeg) {
    opts.type = 'jpeg';
    opts.quality = 82;
  } else {
    opts.type = 'png';
  }
  await page.screenshot(opts);
  const rel = path.relative(config.workspaceRoot, outPath).split(path.sep).join('/');
  return rel;
}

async function runStep(page, step, ctx) {
  const type = String(step?.type || '').toLowerCase();
  if (type === 'wait') {
    await sleep(clampInt(step.ms, 500, 0, 15000));
  } else if (type === 'screenshot') {
    const rel = await captureOne(page, {
      config: ctx.config,
      label: ctx.label,
      index: ctx.shots.length + 1,
      name: step.name,
      fullPage: step.full_page ?? ctx.fullPage,
      format: step.format || ctx.format,
    });
    ctx.shots.push(rel);
  } else if (type === 'click') {
    const fallbackX = Number.isFinite(Number(step.x)) ? Number(step.x) : Math.round(ctx.width / 2);
    const fallbackY = Number.isFinite(Number(step.y)) ? Number(step.y) : Math.round(ctx.height / 2);
    if (step.selector) {
      try {
        await page.click(step.selector, { timeout: clampInt(step.timeout_ms, 1500, 300, 8000) });
      } catch {
        await page.mouse.click(fallbackX, fallbackY);
      }
    } else {
      await page.mouse.click(fallbackX, fallbackY);
    }
  } else if (type === 'key') {
    const key = normalizeKey(step.key);
    const hold = clampInt(step.duration_ms, 350, 30, 5000);
    await page.keyboard.down(key);
    await sleep(hold);
    await page.keyboard.up(key);
  } else if (type === 'press') {
    await page.keyboard.press(normalizeKey(step.key));
  } else if (type === 'type') {
    await page.keyboard.type(String(step.text || ''), { delay: 15 });
  } else if (type === 'move') {
    const x = Number.isFinite(Number(step.x)) ? Number(step.x) : Math.round(ctx.width / 2);
    const y = Number.isFinite(Number(step.y)) ? Number(step.y) : Math.round(ctx.height / 2);
    await page.mouse.move(x, y, { steps: 12 });
  } else if (type === 'scroll') {
    const dy = Number.isFinite(Number(step.dy)) ? Number(step.dy) : 600;
    await page.evaluate((amount) => window.scrollBy(0, amount), dy);
    await sleep(250);
  } else if (type === 'wait_for') {
    if (step.selector) {
      await page.waitForSelector(step.selector, { timeout: clampInt(step.timeout_ms, 8000, 500, 25000) });
    } else if (step.text) {
      await page.waitForFunction(
        (text) => document.body && document.body.innerText.includes(text),
        { timeout: clampInt(step.timeout_ms, 8000, 500, 25000) },
        String(step.text)
      );
    } else {
      await sleep(500);
    }
  } else {
    throw new Error(`Unknown step type "${step?.type}".`);
  }
}

async function captureScreenshotsOnce(args = {}, { config, launchImpl = null, env = config?.env || process.env } = {}) {
  const target = await resolveBrowserTarget(args, { config, env });
  // Game mode defaults to a lighter viewport: software WebGL + 1024 shadow maps
  // fit the Render free instance (512MB) reliably, while websites stay 1280x800.
  const defaultWidth = args.play ? 400 : 1280;
  const defaultHeight = args.play ? 250 : 800;
  const width = clampInt(args.width, defaultWidth, 320, 2560);
  const height = clampInt(args.height, defaultHeight, 240, 1600);
  const waitMs = clampInt(args.wait_ms, 1200, 0, 15000);
  const fullPage = Boolean(args.full_page);
  const label = target.label || 'site';

  let steps;
  if (Array.isArray(args.steps) && args.steps.length) {
    steps = args.steps.slice(0, 40);
  } else if (args.play) {
    steps = buildDefaultPlaySteps({ width, height, waitMs });
  } else {
    const count = clampInt(args.count, 1, 1, 6);
    steps = [{ type: 'wait', ms: waitMs }];
    for (let i = 0; i < count; i++) {
      if (i > 0) steps.push({ type: 'wait', ms: 650 });
      steps.push({ type: 'screenshot', name: count > 1 ? `shot-${i + 1}` : undefined });
    }
  }

  let browser;
  let safetyTimer = null;
  let shotsMade = 0;
  try {
    if (launchImpl) {
      browser = await launchImpl({ width, height });
    } else {
      const executablePath = findChromiumPath(env);
      if (!executablePath) {
        throw new Error(
          'Headless Chromium is not installed. Use the Docker deployment (Dockerfile installs chromium) or set CHROMIUM_PATH.'
        );
      }
      let puppeteer;
      try {
        puppeteer = await import('puppeteer-core');
      } catch {
        throw new Error('puppeteer-core is not installed. Run npm install in the app folder.');
      }
      browser = await puppeteer.launch({
        executablePath,
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--enable-unsafe-swiftshader',
          '--use-gl=angle',
          '--use-angle=swiftshader',
          '--ignore-gpu-blocklist',
          '--hide-scrollbars',
          '--mute-audio',
          '--allow-file-access-from-files',
          '--disable-background-networking',
          '--disable-extensions',
          '--disable-sync',
          '--disable-default-apps',
          '--no-first-run',
          '--disable-translate',
          '--disable-features=site-per-process,IsolateOrigins,Translate,BackForwardCache,AcceptCHFrame,MediaRouter,OptimizationHints',
          `--window-size=${width},${height}`,
        ],
      });
    }

    safetyTimer = setTimeout(() => {
      try {
        browser?.close?.();
      } catch {
        /* ignore */
      }
    }, 90000);
    if (typeof safetyTimer.unref === 'function') safetyTimer.unref();
    const page = await browser.newPage();
    await page.setViewport({ width, height, deviceScaleFactor: 1 });
    const consoleErrors = [];
    if (typeof page.on === 'function') {
      page.on('console', (msg) => {
        try {
          if (msg.type() !== 'error' || consoleErrors.length >= 12) return;
          const text = String(msg.text()).slice(0, 300);
          const locUrl = String(msg.location?.()?.url || '');
          // Ignore favicon noise and generic resource errors (captured with URLs below).
          if (/favicon/i.test(locUrl) || /favicon/i.test(text)) return;
          if (/^Failed to load resource:/i.test(text)) return;
          consoleErrors.push(text);
        } catch {
          /* ignore */
        }
      });
      page.on('pageerror', (err) => {
        if (consoleErrors.length < 12) consoleErrors.push(String(err?.message || err).slice(0, 300));
      });
      page.on('response', (res) => {
        try {
          const status = res.status();
          const url = String(res.url());
          if (status >= 400 && !/favicon\.ico/i.test(url) && consoleErrors.length < 12) {
            consoleErrors.push(`HTTP ${status} ${url.slice(0, 220)}`);
          }
        } catch {
          /* ignore */
        }
      });
    }

    if (typeof page.evaluateOnNewDocument === 'function') {
      // Headless pointer lock can hang or crash the target; games have a drag-look fallback.
      await page.evaluateOnNewDocument(() => {
        try {
          Element.prototype.requestPointerLock = function requestPointerLock() {
            return Promise.resolve();
          };
          if (Document.prototype.exitPointerLock) Document.prototype.exitPointerLock = function exitPointerLock() {};
        } catch {
          /* ignore */
        }
      });
    }

    const gotoTimeout = clampInt(args.timeout_ms, 5000, 2000, 15000);
    try {
      await page.goto(target.url, { waitUntil: 'domcontentloaded', timeout: gotoTimeout });
    } catch (err) {
      // Some games keep loading assets; still capture if DOM is available.
      const msg = String(err?.message || err);
      if (!/timeout/i.test(msg)) throw err;
    }
    await sleep(250);
    const title = typeof page.title === 'function' ? await page.title().catch(() => '') : '';

    const rawFormat = String(args.format || '').toLowerCase();
    const format = rawFormat === 'jpg' || rawFormat === 'jpeg' ? 'jpeg' : rawFormat === 'png' ? 'png' : 'jpeg';
    const ctx = { config, label, width, height, fullPage, format, shots: [] };
    for (const step of steps) {
      await runStep(page, step, ctx);
      shotsMade = ctx.shots.length;
    }
    if (!ctx.shots.length) {
      const rel = await captureOne(page, { config, label, index: 1, name: 'final', fullPage, format: ctx.format });
      ctx.shots.push(rel);
    }
    const safeTitle = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    return {
      ok: true,
      url: target.url,
      title: safeTitle,
      screenshots: ctx.shots,
      consoleErrors,
      steps: steps.length,
      note: `Captured ${ctx.shots.length} screenshot(s) inline in chat.${consoleErrors.length ? ` Console errors: ${consoleErrors.slice(0, 3).join(' | ')}` : ''}`,
    };
  } catch (err) {
    if (err && typeof err === 'object') err.partialShots = shotsMade;
    throw err;
  } finally {
    if (safetyTimer) clearTimeout(safetyTimer);
    if (browser && typeof browser.close === 'function') {
      try {
        await browser.close();
      } catch {
        /* ignore */
      }
    }
  }
}

/**
 * Capture screenshots of a page. `launchImpl` is injectable for unit tests.
 * Retries once with a smaller viewport if Chromium crashes (low-memory hosts).
 * @returns {Promise<{ok:boolean,url:string,title:string,screenshots:string[],consoleErrors:string[],steps:number}>}
 */
async function captureScreenshotsWithRetry(args = {}, opts = {}) {
  try {
    return await captureScreenshotsOnce(args, opts);
  } catch (err) {
    const msg = String(err?.message || err);
    const partial = Number(err?.partialShots || 0);
    if (!args._retry && partial === 0 && /Target closed|Session closed|Target crashed|Page crashed|browser has disconnected/i.test(msg)) {
      const w = clampInt(args.width, args.play ? 400 : 1280, 320, 2560);
      const h = clampInt(args.height, args.play ? 250 : 800, 240, 1600);
      if (w > 360 || h > 225) {
        await sleep(1200);
        return captureScreenshotsOnce(
          { ...args, width: Math.min(w, 360), height: Math.min(h, 225), _retry: true },
          opts
        );
      }
    }
    throw err;
  }
}

let browserQueue = Promise.resolve();

/** Serialize browser runs: two Chromium instances at once would OOM a 512MB host. */
export function captureScreenshots(args = {}, opts = {}) {
  const run = browserQueue.then(
    () => captureScreenshotsWithRetry(args, opts),
    () => captureScreenshotsWithRetry(args, opts)
  );
  browserQueue = run.then(
    () => sleep(300),
    () => sleep(300)
  ).catch(() => {});
  return run;
}

export function createBrowserHandlers({ config, launchImpl = null }) {
  return {
    async browser_screenshot(args = {}) {
      return captureScreenshots(args, { config, launchImpl });
    },
  };
}
