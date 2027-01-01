// Runtime settings persisted in data/settings.json.
// Only safe, non-secret preferences are stored here — API keys never enter this file.
import fs from 'node:fs';
import path from 'node:path';

export const WEB_SEARCH_PROVIDERS = ['auto', 'ddg', 'bing', 'wikipedia', 'brave', 'tavily'];
export const SECRET_KEY_RE = /(api[_-]?key|token|secret|password|passwd|credential|authorization|cookie)/i;

const TARGET_PATTERN_RE = /^(\*\.)?[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/i;
const MODEL_RE = /^[a-zA-Z0-9._:/-]{1,120}$/;
const NAME_RE = /^[^\u0000-\u001f<>]{1,60}$/;

export function settingsFilePath(config) {
  return config.settingsFile || path.resolve(config.workspaceRoot, 'data', 'settings.json');
}

export function readSettingsFile(file) {
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

export function defaultAllowedTargets(config) {
  const raw = config.baseSecurityAllowedTargets
    ?? (config.baseEnv && config.baseEnv.SECURITY_ALLOWED_TARGETS)
    ?? 'rozhost.in,*.rozhost.in';
  return String(raw)
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function defaultSettings(config) {
  return {
    autoApprove: Boolean(config.baseAutoApprove ?? config.autoApprove),
    securityAllowedTargets: defaultAllowedTargets(config),
    webSearchProvider: String(
      config.baseWebSearchProvider || config.webSearchProvider || 'auto'
    ).toLowerCase(),
    modelOverride: '',
    agentName: String(config.baseAgentName || 'Max AI'),
  };
}

/** Merge persisted settings over environment defaults, ignoring unknown/secret keys. */
export function effectiveSettings(config) {
  const defaults = defaultSettings(config);
  const stored = readSettingsFile(settingsFilePath(config));
  const out = { ...defaults };
  if (typeof stored.autoApprove === 'boolean') out.autoApprove = stored.autoApprove;
  if (Array.isArray(stored.securityAllowedTargets) && stored.securityAllowedTargets.length) {
    out.securityAllowedTargets = stored.securityAllowedTargets.map((s) => String(s).trim().toLowerCase()).filter(Boolean);
  }
  if (typeof stored.webSearchProvider === 'string' && WEB_SEARCH_PROVIDERS.includes(stored.webSearchProvider)) {
    out.webSearchProvider = stored.webSearchProvider;
  }
  if (typeof stored.modelOverride === 'string' && stored.modelOverride.trim()) {
    out.modelOverride = stored.modelOverride.trim();
  }
  if (typeof stored.agentName === 'string' && stored.agentName.trim()) {
    out.agentName = stored.agentName.trim();
  }
  return out;
}

/** Apply effective settings onto the live config object so tools read them at request time. */
export function applyRuntimeSettings(config) {
  if (!config) return null;
  const settings = effectiveSettings(config);
  const baseEnv = config.baseEnv || config.env || process.env;
  config.autoApprove = Boolean(settings.autoApprove);
  config.webSearchProvider = settings.webSearchProvider;
  config.securityAllowedTargets = settings.securityAllowedTargets;
  config.agentName = settings.agentName;
  config.modelOverride = settings.modelOverride;
  config.env = {
    ...baseEnv,
    SECURITY_ALLOWED_TARGETS: settings.securityAllowedTargets.join(','),
    WEB_SEARCH_PROVIDER: settings.webSearchProvider,
  };
  if (config.provider) {
    const baseModel = config.baseModel || config.provider.model;
    config.provider.model = settings.modelOverride || baseModel;
  }
  return settings;
}

function validateTargets(value) {
  let list;
  if (Array.isArray(value)) list = value;
  else if (typeof value === 'string') list = value.split(',');
  else throw new Error('securityAllowedTargets must be an array or comma-separated string.');
  const clean = [];
  for (const item of list) {
    const target = String(item ?? '').trim().toLowerCase();
    if (!target) continue;
    if (target.length > 253 || !TARGET_PATTERN_RE.test(target)) {
      throw new Error(`Invalid allowed target "${target}". Use domains like example.com or *.example.com.`);
    }
    if (!clean.includes(target)) clean.push(target);
  }
  if (!clean.length) throw new Error('securityAllowedTargets must contain at least one domain.');
  if (clean.length > 50) throw new Error('Too many allowed targets (max 50).');
  return clean;
}

/** Validate a PATCH payload. Throws Error with a user-safe message. */
export function validateSettingsPatch(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new Error('Settings body must be a JSON object.');
  }
  const patch = {};
  for (const [key, value] of Object.entries(body)) {
    if (SECRET_KEY_RE.test(key)) {
      throw new Error(`Secret fields like "${key}" cannot be stored in settings. Use environment variables for API keys.`);
    }
    if (key === 'autoApprove') {
      if (typeof value !== 'boolean') throw new Error('autoApprove must be a boolean.');
      patch.autoApprove = value;
    } else if (key === 'securityAllowedTargets') {
      patch.securityAllowedTargets = validateTargets(value);
    } else if (key === 'webSearchProvider') {
      const p = String(value ?? '').trim().toLowerCase();
      if (!WEB_SEARCH_PROVIDERS.includes(p)) {
        throw new Error(`webSearchProvider must be one of: ${WEB_SEARCH_PROVIDERS.join(', ')}.`);
      }
      patch.webSearchProvider = p;
    } else if (key === 'modelOverride') {
      const m = String(value ?? '').trim();
      if (m && !MODEL_RE.test(m)) throw new Error('modelOverride contains invalid characters or is too long.');
      patch.modelOverride = m;
    } else if (key === 'agentName') {
      const n = String(value ?? '').trim();
      if (!n || !NAME_RE.test(n)) throw new Error('agentName must be 1-60 printable characters.');
      patch.agentName = n;
    } else {
      throw new Error(`Unknown or read-only setting "${key}".`);
    }
  }
  if (Object.keys(patch).length === 0) throw new Error('No valid settings provided.');
  return patch;
}

export function saveSettingsPatch(config, patch) {
  const file = settingsFilePath(config);
  const current = readSettingsFile(file);
  const next = { ...current, ...patch };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, file);
  return applyRuntimeSettings(config);
}

export function publicSettings(config, extra = {}) {
  const settings = effectiveSettings(config);
  const provider = config.provider?.provider || null;
  return {
    agentName: settings.agentName,
    provider,
    model: config.provider?.model || null,
    baseModel: config.baseModel || config.provider?.model || null,
    modelOverride: settings.modelOverride,
    defaultModels: {
      gemini: config.baseEnv?.GEMINI_MODEL || 'gemini-3.5-flash-lite',
      grok: config.baseEnv?.GROK_MODEL || 'grok-4',
    },
    autoApprove: settings.autoApprove,
    authEnabled: Boolean(extra.authEnabled),
    securityAllowedTargets: settings.securityAllowedTargets,
    webSearchProvider: settings.webSearchProvider,
    webSearchProviders: WEB_SEARCH_PROVIDERS,
    workspace: {
      root: config.workspaceRoot,
      memory: config.memoryDir,
      generated: config.generatedDir,
      skills: config.skillsDir,
    },
    version: extra.version || null,
    featureFlags: {
      imageTool: Boolean(config.enableImageTool),
      automations: config.automationsEnabled !== false,
      streaming: Boolean(config.stream),
      googleAuth: Boolean(config.googleEnabled),
      authConfigured: Boolean(config.authToken),
    },
    providerConfigured: Boolean(config.provider),
    providerError: config.provider ? null : config.providerError || null,
  };
}
