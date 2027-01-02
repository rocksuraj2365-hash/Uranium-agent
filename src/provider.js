// OpenAI-compatible chat completions client for Gemini and xAI Grok.
// Built-in fetch only. Supports non-streaming and SSE streaming, timeouts, retries.

export class ProviderError extends Error {
  constructor(message, { status = 0, retryable = false, provider = '' } = {}) {
    super(message);
    this.name = 'ProviderError';
    this.status = status;
    this.retryable = retryable;
    this.provider = provider;
  }
}

const RETRYABLE_STATUS = new Set([408, 409, 425, 429, 500, 502, 503, 504]);

export function buildHeaders(apiKey, stream = false) {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
    Accept: stream ? 'text/event-stream' : 'application/json',
  };
}

/**
 * Build the request body for /chat/completions.
 * Only OpenAI-compatible fields are sent so both Gemini and xAI accept it.
 */
export function buildPayload({ model, messages, tools = [], stream = false }) {
  const payload = {
    model,
    messages,
    stream: Boolean(stream),
  };
  if (Array.isArray(tools) && tools.length > 0) {
    payload.tools = tools;
    payload.tool_choice = 'auto';
  }
  return payload;
}

export function friendlyHttpError(status, bodyText, provider = '') {
  let detail = '';
  try {
    const parsed = JSON.parse(bodyText);
    detail = parsed?.error?.message || parsed?.message || parsed?.error || '';
    if (typeof detail !== 'string') detail = JSON.stringify(detail);
  } catch {
    detail = String(bodyText || '').slice(0, 500);
  }
  const who = provider ? `${provider} ` : '';
  if (status === 401 || status === 403) {
    return `${who}API key rejected (HTTP ${status}). Check the key in .env — ${detail || 'unauthorized'}`;
  }
  if (status === 404) {
    return `${who}model or endpoint not found (HTTP 404). Check the model name — ${detail || 'not found'}`;
  }
  if (status === 429) {
    return `${who}rate limit / quota exceeded (HTTP 429). Wait a bit or check your plan — ${detail || 'too many requests'}`;
  }
  if (status >= 500) {
    return `${who}server error (HTTP ${status}). Try again shortly — ${detail || 'server error'}`;
  }
  return `${who}request failed (HTTP ${status}) — ${detail || 'unknown error'}`;
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason || new Error('Aborted'));
    const t = setTimeout(resolve, ms);
    if (signal) {
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(t);
          reject(signal.reason || new Error('Aborted'));
        },
        { once: true }
      );
    }
  });
}

/** Parse an SSE stream from a fetch Response into a single assistant message. */
export async function consumeSseStream(body, onDelta) {
  const decoder = new TextDecoder();
  let buffer = '';
  let content = '';
  let finishReason = null;
  const toolCalls = new Map();

  const handleEvent = (rawEvent) => {
    const dataLines = rawEvent
      .split(/\r?\n/)
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).trim());
    if (dataLines.length === 0) return;
    const data = dataLines.join('\n');
    if (!data || data === '[DONE]') return;
    let json;
    try {
      json = JSON.parse(data);
    } catch {
      return;
    }
    const choice = json?.choices?.[0];
    if (!choice) return;
    if (choice.finish_reason) finishReason = choice.finish_reason;
    const delta = choice.delta || {};
    if (typeof delta.content === 'string' && delta.content.length > 0) {
      content += delta.content;
      if (onDelta) {
        try {
          onDelta(delta.content);
        } catch {
          /* UI callback errors must not break the stream */
        }
      }
    }
    if (Array.isArray(delta.tool_calls)) {
      for (const tc of delta.tool_calls) {
        const idx = tc.index ?? 0;
        if (!toolCalls.has(idx)) {
          toolCalls.set(idx, {
            id: tc.id || `call_${idx}`,
            type: 'function',
            function: { name: '', arguments: '' },
          });
        }
        const entry = toolCalls.get(idx);
        if (tc.id) entry.id = tc.id;
        if (tc.extra_content) entry.extra_content = tc.extra_content;
        if (tc.function?.name) entry.function.name += tc.function.name;
        if (tc.function?.arguments) entry.function.arguments += tc.function.arguments;
      }
    }
  };

  const iterate = async (chunks) => {
    for await (const chunk of chunks) {
      buffer += decoder.decode(chunk, { stream: true });
      let sep;
      while ((sep = buffer.search(/\r?\n\r?\n/)) !== -1) {
        const rawEvent = buffer.slice(0, sep);
        buffer = buffer.slice(sep + buffer.slice(sep).match(/^\r?\n\r?\n/)[0].length);
        handleEvent(rawEvent);
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) handleEvent(buffer);
  };

  if (body && typeof body[Symbol.asyncIterator] === 'function') {
    await iterate(body);
  } else if (body && typeof body.getReader === 'function') {
    await iterate(body);
  } else if (typeof body === 'string') {
    for (const evt of body.split(/\r?\n\r?\n/)) handleEvent(evt);
  }

  const calls = [...toolCalls.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, tc]) => tc)
    .filter((tc) => tc.function.name);

  const message = { role: 'assistant', content };
  if (calls.length > 0) message.tool_calls = calls;
  return { message, finishReason };
}

export function createProvider(config, { fetchImpl = globalThis.fetch } = {}) {
  if (!config.provider) {
    throw new Error(config.providerError || 'Provider not configured');
  }
  const primary = config.provider;
  const endpoints = [primary, ...(Array.isArray(primary.fallbacks) ? primary.fallbacks : [])];
  const { provider, apiKey, baseUrl, model } = primary;

  function endpointChoices() {
    const out = [];
    for (const ep of endpoints) {
      const keys = Array.isArray(ep.apiKeys) && ep.apiKeys.length > 0 ? ep.apiKeys : [ep.apiKey];
      const models = Array.isArray(ep.models) && ep.models.length > 0 ? ep.models : [ep.model];
      for (const m of models) {
        for (const k of keys) out.push({ ep, key: k, model: m });
      }
    }
    return out;
  }

  async function complete(messages, { tools = [], signal, onDelta, stream = config.stream } = {}) {
    const choices = endpointChoices();
    const distinctAuth = new Set(choices.map((c) => `${c.ep.provider}:${c.key}`)).size;
    const maxRetries = Number.isFinite(Number(config.maxRetries)) ? Math.max(0, Number(config.maxRetries)) : 2;
    let lastError;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      for (let ci = 0; ci < choices.length; ci++) {
        const { ep, key, model: activeModel } = choices[ci];
        const url = `${ep.baseUrl}/chat/completions`;
        const payload = buildPayload({ model: activeModel, messages, tools, stream });
        const timeoutSignal = AbortSignal.timeout(config.requestTimeoutMs);
        const combined = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
        try {
          const res = await fetchImpl(url, {
            method: 'POST',
            headers: buildHeaders(key, stream),
            body: JSON.stringify(payload),
            signal: combined,
          });

          if (!res.ok) {
            const text = await res.text().catch(() => '');
            const retryable = RETRYABLE_STATUS.has(res.status);
            const err = new ProviderError(friendlyHttpError(res.status, text, ep.provider), {
              status: res.status,
              retryable,
              provider: ep.provider,
            });
            lastError = err;
            // Rate limit / bad key / missing model: try next key, model or fallback provider immediately.
            if ((res.status === 401 || res.status === 403) && distinctAuth <= 1) throw err;
            if ([401, 403, 404, 408, 409, 425, 429, 500, 502, 503, 504].includes(res.status)) continue;
            throw err;
          }

          if (stream && res.body) {
            const result = await consumeSseStream(res.body, onDelta);
            result.provider = ep.provider;
            result.model = activeModel;
            return result;
          }

          const data = await res.json();
          if (data?.error) {
            lastError = new ProviderError(
              `${ep.provider} error — ${data.error.message || JSON.stringify(data.error)}`,
              { status: res.status, provider: ep.provider, retryable: true }
            );
            continue;
          }
          const message = data?.choices?.[0]?.message;
          if (!message) {
            lastError = new ProviderError(`${ep.provider} returned an empty response (no choices).`, {
              provider: ep.provider,
              retryable: true,
            });
            continue;
          }
          return {
            message: {
              role: 'assistant',
              content: typeof message.content === 'string' ? message.content : '',
              ...(Array.isArray(message.tool_calls) && message.tool_calls.length > 0
                ? { tool_calls: message.tool_calls }
                : {}),
            },
            finishReason: data?.choices?.[0]?.finish_reason ?? null,
            usage: data?.usage,
            provider: ep.provider,
            model: activeModel,
          };
        } catch (err) {
          if (signal?.aborted) throw new Error('Request cancelled.');
          if (err instanceof ProviderError) {
            lastError = err;
            if ((err.status === 401 || err.status === 403) && distinctAuth <= 1) throw err;
            if (!err.retryable && choices.length === 1) throw err;
            continue;
          }
          if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
            lastError = new ProviderError(
              `${ep.provider} request timed out after ${config.requestTimeoutMs}ms.`,
              { provider: ep.provider, retryable: true }
            );
            continue;
          }
          lastError = new ProviderError(`${ep.provider} network error: ${err?.message || err}`, {
            provider: ep.provider,
            retryable: true,
          });
          continue;
        }
      }
      // All keys/models/providers tried. Retry the whole chain with backoff if the error is retryable.
      if (lastError && lastError.retryable && attempt < maxRetries) {
        const waitMs = Math.min(600 * 2 ** attempt, 5000);
        await sleep(waitMs, signal);
        continue;
      }
      break;
    }
    throw lastError || new ProviderError(`${provider} request failed.`, { provider });
  }

  return {
    provider,
    model,
    baseUrl,
    complete,
    keyCount: Array.isArray(primary.apiKeys) ? primary.apiKeys.length : 1,
    fallbackProviders: endpoints.slice(1).map((ep) => ep.provider),
    models: Array.isArray(primary.models) ? primary.models : [model],
  };
}
