// Deploy tools: trigger Render deploys for the Max AI service and alias host_site for websites/games.
const fn = (name, description, properties = {}, required = []) => ({
  type: 'function',
  function: { name, description, parameters: { type: 'object', properties, required } },
});

export const DEFAULT_RENDER_SERVICE_ID = 'srv-dcrirqks728c73cri0og';
export const DEFAULT_RENDER_OWNER_ID = 'tea-dbagddnbtjjs73f2p600';

export const DEPLOY_TOOL_DEFINITIONS = [
  fn(
    'deploy_service',
    'Trigger a Render deploy for the Max AI service (or a configured service). Uses RENDER_API_KEY and RENDER_SERVICE_ID from environment; polls the deploy briefly and verifies /health. Never accepts or exposes API keys.',
    {
      serviceId: { type: 'string', description: 'Optional Render service id (defaults to RENDER_SERVICE_ID or the Max AI service).' },
      commitId: { type: 'string', description: 'Optional git commit SHA to deploy.' },
      clearCache: {
        type: 'string',
        enum: ['do_not_clear', 'clear'],
        description: 'Render cache option (default do_not_clear).',
      },
      verify: { type: 'boolean', description: 'Verify deploy/health briefly (default true).' },
    },
    []
  ),
  fn(
    'deploy_site',
    'Alias for host_site: publish/update a static website, SPA or 3D game and return its live URL.',
    {
      slug: { type: 'string', description: 'Optional URL slug (2-48 lowercase letters, numbers, hyphens).' },
      title: { type: 'string', description: 'Human-readable site title.' },
      files: {
        type: 'array',
        description: 'Files to publish: [{path, content}]. content is text or {base64}.',
        items: {
          type: 'object',
          properties: {
            path: { type: 'string' },
            content: {
              oneOf: [
                { type: 'string' },
                { type: 'object', properties: { base64: { type: 'string' } }, required: ['base64'] },
              ],
            },
          },
          required: ['path', 'content'],
        },
      },
      directory: { type: 'string', description: 'Workspace-relative directory to publish instead of files[].' },
      entry: { type: 'string', description: 'Optional entry HTML file.' },
    },
    []
  ),
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function resolveEnv(config) {
  return config?.env || process.env;
}

function publicBase(config) {
  const env = resolveEnv(config);
  return (
    String(config?.publicUrl || env.PUBLIC_URL || '').trim().replace(/\/+$/, '') ||
    'https://max-ai-z6f6.onrender.com'
  );
}

/** Build the exact Render API request for triggering a deploy (exported for tests). */
export function buildRenderDeployRequest({ serviceId, commitId, clearCache = 'do_not_clear', apiKey } = {}) {
  const id = String(serviceId || DEFAULT_RENDER_SERVICE_ID).trim();
  if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) throw new Error('Invalid Render service id.');
  const body = { clearCache: clearCache === 'clear' ? 'clear' : 'do_not_clear' };
  if (commitId && String(commitId).trim()) body.commitId = String(commitId).trim();
  return {
    url: `https://api.render.com/v1/services/${encodeURIComponent(id)}/deploys`,
    options: {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
    },
    body,
  };
}

async function readJsonSafe(res) {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * Trigger a Render deploy and briefly poll deploy status + /health.
 * Returns a plain result object; throws a clear error when RENDER_API_KEY is missing.
 */
export async function deployService(args = {}, { config, env = resolveEnv(config), fetchImpl = globalThis.fetch, sleepImpl = sleep } = {}) {
  const apiKey = String(env.RENDER_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error(
      'RENDER_API_KEY is not set. Add RENDER_API_KEY in Render environment (Environment → Environment Variables on the Render service, or .env locally) and restart. You can also set RENDER_SERVICE_ID (default srv-dcrirqks728c73cri0og).'
    );
  }
  const serviceId = String(args.serviceId || env.RENDER_SERVICE_ID || DEFAULT_RENDER_SERVICE_ID).trim();
  const clearCache = args.clearCache === 'clear' ? 'clear' : 'do_not_clear';
  const req = buildRenderDeployRequest({ serviceId, commitId: args.commitId, clearCache, apiKey });

  let res;
  try {
    res = await fetchImpl(req.url, req.options);
  } catch (err) {
    throw new Error(`Render deploy request failed: ${err?.message || String(err)}`);
  }
  const data = await readJsonSafe(res);
  if (!res.ok) {
    const msg = data?.message || data?.error || `HTTP ${res.status}`;
    throw new Error(`Render deploy failed (${res.status}): ${msg}`);
  }

  const deploy = data && typeof data === 'object' ? (data.deploy || data) : {};
  const deployId = deploy.id || data?.id || null;
  const result = {
    ok: true,
    serviceId,
    deployId,
    status: deploy.status || data?.status || 'created',
    commitId: req.body.commitId || null,
    clearCache,
    url: `https://dashboard.render.com/web/${serviceId}/deploys/${deployId || ''}`.replace(/\/$/, ''),
    polls: [],
    health: null,
    note: `Render deploy triggered for ${serviceId}${deployId ? ` (${deployId})` : ''}.`,
  };

  const verify = args.verify !== false;
  if (verify) {
    const pollDelay = Math.max(0, Number(env.DEPLOY_POLL_DELAY_MS ?? 300));
    const pollAttempts = Math.max(0, Math.min(5, Number(env.DEPLOY_POLL_ATTEMPTS ?? 2)));
    for (let i = 0; i < pollAttempts && deployId; i++) {
      if (pollDelay) await sleepImpl(pollDelay);
      try {
        const r = await fetchImpl(
          `https://api.render.com/v1/services/${encodeURIComponent(serviceId)}/deploys/${encodeURIComponent(deployId)}`,
          {
            method: 'GET',
            headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
          }
        );
        if (!r.ok) break;
        const j = await readJsonSafe(r);
        const d = j?.deploy || j || {};
        if (d.status) {
          result.status = d.status;
          result.polls.push(d.status);
          if (['live', 'deactivated', 'canceled', 'failed'].includes(String(d.status))) break;
        }
      } catch {
        break;
      }
    }
    const healthAttempts = Math.max(0, Math.min(3, Number(env.DEPLOY_HEALTH_ATTEMPTS ?? 1)));
    for (let i = 0; i < healthAttempts; i++) {
      if (pollDelay) await sleepImpl(pollDelay);
      try {
        const r = await fetchImpl(`${publicBase(config)}/health`, { method: 'GET' });
        const j = await readJsonSafe(r);
        result.health = { ok: Boolean(r.ok), status: r.status, body: j };
        if (r.ok) break;
      } catch (err) {
        result.health = { ok: false, error: err?.message || String(err) };
      }
    }
  }

  return result;
}

export function createDeployHandlers({ config, fetchImpl = globalThis.fetch, hostSite = null } = {}) {
  return {
    async deploy_service(args = {}) {
      return deployService(args, { config, fetchImpl });
    },
    async deploy_site(args = {}) {
      if (!hostSite) throw new Error('deploy_site is not available in this context.');
      return hostSite(args);
    },
  };
}
