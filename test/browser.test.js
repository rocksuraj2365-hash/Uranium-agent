import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  resolveBrowserTarget,
  buildDefaultPlaySteps,
  captureScreenshots,
  BROWSER_TOOL_DEFINITIONS,
} from '../src/tools/browser.js';

function tempConfig() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'max-browser-'));
  const generatedDir = path.join(root, 'generated');
  fs.mkdirSync(generatedDir, { recursive: true });
  return {
    workspaceRoot: root,
    generatedDir,
    env: { PORT: '3456' },
  };
}

test('browser_screenshot tool definition is registered with url/site/path and play', () => {
  const def = BROWSER_TOOL_DEFINITIONS.find((t) => t.function.name === 'browser_screenshot');
  assert.ok(def);
  const props = def.function.parameters.properties;
  assert.ok(props.url && props.site && props.path && props.play && props.steps);
});

test('resolveBrowserTarget builds local URL for hosted site slug', async () => {
  const config = tempConfig();
  const target = await resolveBrowserTarget({ site: 'my-game' }, { config });
  assert.equal(target.url, 'http://127.0.0.1:3456/sites/my-game/');
  assert.equal(target.kind, 'hosted-site');
});

test('resolveBrowserTarget opens workspace HTML and blocks traversal', async () => {
  const config = tempConfig();
  const html = path.join(config.workspaceRoot, 'generated', 'demo.html');
  fs.writeFileSync(html, '<html><body>hi</body></html>');
  const target = await resolveBrowserTarget({ path: 'generated/demo.html' }, { config });
  assert.match(target.url, /^file:\/\//);
  await assert.rejects(() => resolveBrowserTarget({ path: '../outside.html' }, { config }), /inside the workspace/);
});

test('resolveBrowserTarget only allows localhost for hosted /sites/ pages', async () => {
  const config = tempConfig();
  await assert.rejects(
    () => resolveBrowserTarget({ url: 'http://127.0.0.1:3456/api/settings' }, { config }),
    /Localhost URLs are only allowed/
  );
  const ok = await resolveBrowserTarget({ url: 'http://127.0.0.1:3456/sites/demo/' }, { config });
  assert.equal(ok.kind, 'hosted-site');
});

test('default play steps capture start and gameplay screenshots and click Play', () => {
  const steps = buildDefaultPlaySteps({ width: 1000, height: 600 });
  const shots = steps.filter((s) => s.type === 'screenshot').map((s) => s.name);
  assert.deepEqual(shots, ['start', 'gameplay']);
  assert.ok(steps.some((s) => s.type === 'key' && s.key === 'KeyW'));
  assert.ok(steps.some((s) => s.type === 'click' && s.selector === '#playBtn' && s.y === 336));
});

test('captureScreenshots saves PNGs and returns generated paths with mock browser', async () => {
  const config = tempConfig();
  const calls = [];
  const page = {
    handlers: {},
    on(ev, fn) { this.handlers[ev] = fn; },
    async setViewport(v) { calls.push(['viewport', v]); },
    async goto(url, opts) { calls.push(['goto', url, opts.waitUntil]); },
    async title() { return 'Demo Game'; },
    async screenshot({ path: p, fullPage }) {
      calls.push(['screenshot', path.basename(p), fullPage]);
      fs.writeFileSync(p, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    },
    async click(sel) { calls.push(['click', sel]); },
    async waitForSelector() {},
    async waitForFunction() {},
    keyboard: {
      async down(k) { calls.push(['down', k]); },
      async up(k) { calls.push(['up', k]); },
      async press(k) { calls.push(['press', k]); },
      async type(t) { calls.push(['type', t]); },
    },
    mouse: {
      async click(x, y) { calls.push(['mouse-click', x, y]); },
      async move(x, y) { calls.push(['move', x, y]); },
    },
    async evaluate(fn, arg) { calls.push(['evaluate', arg]); },
  };
  let closed = false;
  const launchImpl = async () => ({
    async newPage() { return page; },
    async close() { closed = true; },
  });
  const result = await captureScreenshots(
    { site: 'demo', play: true, wait_ms: 10 },
    { config, launchImpl }
  );
  assert.equal(result.ok, true);
  assert.equal(result.title, 'Demo Game');
  assert.equal(result.screenshots.length, 2);
  for (const rel of result.screenshots) {
    assert.match(rel, /^generated\/screenshot-demo-/);
    assert.match(rel, /\.jpg$/);
    assert.ok(fs.existsSync(path.join(config.workspaceRoot, rel)));
  }
  assert.equal(closed, true);
  assert.ok(calls.some((c) => c[0] === 'goto' && c[1] === 'http://127.0.0.1:3456/sites/demo/'));
  assert.ok(calls.some((c) => c[0] === 'down' && c[1] === 'KeyW'));
  assert.ok(calls.some((c) => c[0] === 'click' && c[1] === '#playBtn'));
});

test('captureScreenshots reports missing chromium clearly', async () => {
  const config = tempConfig();
  const old = process.env.CHROMIUM_PATH;
  delete process.env.CHROMIUM_PATH;
  const prev = config.env;
  config.env = { ...prev, CHROMIUM_PATH: '/nonexistent/chromium' };
  // Only run when no system chromium exists in the test environment.
  const hasSystem = ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome'].some((p) => fs.existsSync(p));
  try {
    if (!hasSystem) {
      await assert.rejects(
        () => captureScreenshots({ site: 'demo' }, { config }),
        /Headless Chromium is not installed/
      );
    }
  } finally {
    config.env = prev;
    if (old !== undefined) process.env.CHROMIUM_PATH = old;
  }
});
