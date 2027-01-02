import path from 'node:path';

export const DEFAULT_BASE_URLS = {
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai',
  grok: 'https://api.x.ai/v1',
  groq: 'https://api.groq.com/openai/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  cerebras: 'https://api.cerebras.ai/v1',
};

export const DEFAULT_MODELS = {
  gemini: 'gemini-3.5-flash-lite',
  grok: 'grok-4',
  groq: 'llama-3.3-70b-versatile',
  openrouter: 'meta-llama/llama-3.3-70b-instruct:free',
  cerebras: 'llama-3.3-70b',
};

export const DEFAULT_MODEL_CHAINS = {
  gemini: ['gemini-3.5-flash-lite', 'gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.0-flash-lite'],
  grok: ['grok-4', 'grok-3-mini', 'grok-3'],
  groq: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'],
  openrouter: ['meta-llama/llama-3.3-70b-instruct:free', 'google/gemma-2-9b-it:free', 'mistralai/mistral-7b-instruct:free'],
  cerebras: ['llama-3.3-70b', 'llama-3.1-8b'],
};

const PROVIDER_ENV_KEYS = {
  gemini: ['GEMINI_API_KEY', 'GEMINI_API_KEYS'],
  grok: ['GROK_API_KEY', 'GROK_API_KEYS'],
  groq: ['GROQ_API_KEY', 'GROQ_API_KEYS'],
  openrouter: ['OPENROUTER_API_KEY', 'OPENROUTER_API_KEYS'],
  cerebras: ['CEREBRAS_API_KEY', 'CEREBRAS_API_KEYS'],
};

const PROVIDER_BASE_ENV = {
  gemini: 'GEMINI_BASE_URL',
  grok: 'GROK_BASE_URL',
  groq: 'GROQ_BASE_URL',
  openrouter: 'OPENROUTER_BASE_URL',
  cerebras: 'CEREBRAS_BASE_URL',
};

const PROVIDER_MODEL_ENV = {
  gemini: 'GEMINI_MODEL',
  grok: 'GROK_MODEL',
  groq: 'GROQ_MODEL',
  openrouter: 'OPENROUTER_MODEL',
  cerebras: 'CEREBRAS_MODEL',
};

const PROVIDER_FALLBACK_ENV = {
  gemini: 'GEMINI_FALLBACK_MODELS',
  grok: 'GROK_FALLBACK_MODELS',
  groq: 'GROQ_FALLBACK_MODELS',
  openrouter: 'OPENROUTER_FALLBACK_MODELS',
  cerebras: 'CEREBRAS_FALLBACK_MODELS',
};

function splitList(value) {
  return String(value || '')
    .split(/[,\n;]+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

function unique(list) {
  return [...new Set(list.filter(Boolean))];
}

function num(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function bool(value, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

function providerKeys(env, name) {
  const [single, multi] = PROVIDER_ENV_KEYS[name];
  return unique([...splitList(env[single]), ...splitList(env[multi])]);
}

function buildProviderEndpoint(env, name) {
  const keys = providerKeys(env, name);
  if (keys.length === 0) return null;
  const baseUrl = String(env[PROVIDER_BASE_ENV[name]] || DEFAULT_BASE_URLS[name]).replace(/\/+$/, '');
  const configuredModel = String(env[PROVIDER_MODEL_ENV[name]] || '').trim();
  const primaryModel = configuredModel || DEFAULT_MODELS[name];
  const extraModels = splitList(env[PROVIDER_FALLBACK_ENV[name]]);
  const models = unique([primaryModel, ...extraModels, ...(DEFAULT_MODEL_CHAINS[name] || [])]);
  return { provider: name, apiKey: keys[0], apiKeys: keys, baseUrl, model: primaryModel, models };
}

/**
 * Decide which provider to use.
 * Explicit AI_PROVIDER wins; otherwise auto-pick gemini if its key exists, then grok.
 * Supports multiple keys per provider (GEMINI_API_KEYS etc.) and free fallback providers
 * (GROQ_API_KEY, OPENROUTER_API_KEY, CEREBRAS_API_KEY, GROK_API_KEY) for rate-limit resilience.
 */
export function resolveProvider(env = {}) {
  const explicit = String(env.AI_PROVIDER || '').trim().toLowerCase();
  const hasGemini = providerKeys(env, 'gemini').length > 0;
  const hasGrok = providerKeys(env, 'grok').length > 0;

  let provider;
  if (explicit === 'gemini' || explicit === 'grok') {
    provider = explicit;
  } else if (explicit && explicit !== 'auto') {
    throw new Error(`Unknown AI_PROVIDER "${explicit}". Use "gemini" or "grok".`);
  } else if (hasGemini) {
    provider = 'gemini';
  } else if (hasGrok) {
    provider = 'grok';
  } else {
    throw new Error(
      'No AI provider configured. Set GEMINI_API_KEY or GROK_API_KEY in .env (copy .env.example to .env).'
    );
  }

  const primary = buildProviderEndpoint(env, provider);
  if (!primary) {
    const name = provider === 'gemini' ? 'GEMINI_API_KEY' : 'GROK_API_KEY';
    throw new Error(`AI_PROVIDER=${provider} but ${name} is missing. Add it to .env.`);
  }

  const order = ['grok', 'groq', 'openrouter', 'cerebras', 'gemini'];
  const fallbacks = [];
  for (const name of order) {
    if (name === provider) continue;
    const ep = buildProviderEndpoint(env, name);
    if (ep) fallbacks.push(ep);
  }
  return { ...primary, fallbacks };
}

export function loadConfig(env = process.env) {
  const cwd = process.cwd();
  const workspaceRoot = path.resolve(env.WORKSPACE_ROOT || cwd);
  const googleClientId = String(env.GOOGLE_CLIENT_ID || '').trim();
  const googleClientSecret = String(env.GOOGLE_CLIENT_SECRET || '').trim();
  const googleRedirectUri = String(env.GOOGLE_REDIRECT_URI || '').trim();
  const allowedEmailsRaw = String(env.ALLOWED_EMAILS || '').trim() || 'rocksuraj2365@gmail.com';
  const allowedEmails = allowedEmailsRaw
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  let providerInfo = null;
  let providerError = null;
  try {
    providerInfo = resolveProvider(env);
  } catch (err) {
    providerError = err.message;
  }

  const autoApproveDefault = bool(env.AUTO_APPROVE, false);
  const webSearchProviderDefault = String(env.WEB_SEARCH_PROVIDER || 'auto').trim().toLowerCase() || 'auto';
  const securityAllowedTargetsDefault = String(env.SECURITY_ALLOWED_TARGETS ?? 'rozhost.in,*.rozhost.in')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  return {
    env,
    baseEnv: { ...env },
    settingsFile: path.resolve(workspaceRoot, env.SETTINGS_FILE || path.join('data', 'settings.json')),
    baseAutoApprove: autoApproveDefault,
    baseWebSearchProvider: webSearchProviderDefault,
    baseSecurityAllowedTargets: securityAllowedTargetsDefault,
    baseAgentName: String(env.AGENT_NAME || '').trim() || 'Max AI',
    baseModel: providerInfo?.model || null,
    agentName: String(env.AGENT_NAME || '').trim() || 'Max AI',
    modelOverride: '',
    securityAllowedTargets: securityAllowedTargetsDefault,
    workspaceRoot,
    memoryDir: path.resolve(workspaceRoot, env.MEMORY_DIR || 'memory'),
    sessionsDir: path.resolve(workspaceRoot, env.SESSIONS_DIR || path.join('data', 'sessions')),
    generatedDir: path.resolve(workspaceRoot, env.GENERATED_DIR || 'generated'),
    automationsFile: path.resolve(workspaceRoot, env.AUTOMATIONS_FILE || path.join('data', 'automations.json')),
    agentsFile: path.resolve(workspaceRoot, env.AGENTS_FILE || path.join('data', 'agents.json')),
    subagentJobsFile: path.resolve(workspaceRoot, env.SUBAGENT_JOBS_FILE || path.join('data', 'subagent-jobs.json')),
    automationLogFile: path.resolve(workspaceRoot, env.AUTOMATION_LOG_FILE || path.join('data', 'automation-runs.log')),
    automationIntervalMs: num(env.AUTOMATION_INTERVAL_MS, 30000),
    automationsEnabled: bool(env.AUTOMATIONS_ENABLED, true),
    skillsDir: path.resolve(workspaceRoot, env.SKILLS_DIR || 'skills'),
    sitesDir: path.resolve(workspaceRoot, env.SITES_DIR || 'sites'),
    sitesFile: path.resolve(workspaceRoot, env.SITES_FILE || path.join('data', 'sites.json')),
    assetCacheDir: path.resolve(workspaceRoot, env.ASSET_CACHE_DIR || path.join('data', 'asset-cache')),
    publicUrl: String(env.PUBLIC_URL || '').trim().replace(/\/+$/, ''),
    hostingRepo: String(env.HOSTING_REPO || '').trim(),
    autoApprove: autoApproveDefault,
    maxIterations: num(env.MAX_ITERATIONS, 12),
    maxToolOutput: num(env.MAX_TOOL_OUTPUT, 8000),
    maxContextChars: num(env.MAX_CONTEXT_CHARS, 120000),
    requestTimeoutMs: num(env.REQUEST_TIMEOUT_MS, 90000),
    maxRetries: Number.isFinite(Number(env.MAX_RETRIES)) ? Math.max(0, Number(env.MAX_RETRIES)) : 2,
    stream: bool(env.STREAM, false),
    enableImageTool: bool(env.ENABLE_IMAGE_TOOL, false),
    geminiApiKey: String(env.GEMINI_API_KEY || '').trim(),
    geminiBaseUrl: String(env.GEMINI_BASE_URL || DEFAULT_BASE_URLS.gemini)
      .replace(/\/openai\/?$/, '')
      .replace(/\/+$/, ''),
    imageModel: String(env.IMAGE_MODEL || '').trim() || 'gemini-2.5-flash-image',
    ttsModel: String(env.TTS_MODEL || '').trim() || 'gemini-2.5-flash-preview-tts',
    githubToken: String(env.GITHUB_TOKEN || '').trim(),
    braveApiKey: String(env.BRAVE_API_KEY || '').trim(),
    tavilyApiKey: String(env.TAVILY_API_KEY || '').trim(),
    webSearchProvider: webSearchProviderDefault,
    webSearchRegion: String(env.WEB_SEARCH_REGION || '').trim(),
    port: num(env.PORT, 3000),
    host: env.HOST || '127.0.0.1',
    accessToken: String(env.ACCESS_TOKEN || '').trim(),
    agentToken: String(env.AGENT_TOKEN || '').trim(),
    // ACCESS_TOKEN is the primary auth secret; AGENT_TOKEN remains a legacy alias.
    authToken: String(env.ACCESS_TOKEN || env.AGENT_TOKEN || '').trim(),
    googleClientId,
    googleClientSecret,
    googleRedirectUri,
    googleEnabled: Boolean(googleClientId && googleClientSecret),
    allowedEmails,
    isProduction: env.NODE_ENV === 'production' || Boolean(env.RENDER && !['0', 'false'].includes(String(env.RENDER).toLowerCase())),
    provider: providerInfo,
    providerError,
  };
}
