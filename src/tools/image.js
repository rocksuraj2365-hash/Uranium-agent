// generate_image via Gemini image models (gemini-2.5-flash-image / gemini-3.1-flash-image).
// Saves the generated image into the workspace generated/ folder and returns its path.
import fs from 'node:fs';
import path from 'node:path';

export function geminiKeyFor(config, toolName = 'This tool') {
  const key = String(config?.geminiApiKey || '').trim()
    || (config?.provider?.provider === 'gemini' ? String(config.provider.apiKey || '').trim() : '');
  if (key) return key;
  if (config?.provider?.provider === 'grok') {
    throw new Error(
      `${toolName} is not supported with xAI Grok. Set GEMINI_API_KEY (Gemini) in .env to enable Gemini image/audio generation.`
    );
  }
  throw new Error(`${toolName} requires GEMINI_API_KEY to be set in .env.`);
}

export function geminiBase(config) {
  const raw = String(config?.geminiBaseUrl || config?.provider?.baseUrl || 'https://generativelanguage.googleapis.com/v1beta');
  return raw.replace(/\/openai\/?$/, '').replace(/\/+$/, '');
}

function extensionForMime(mime) {
  const m = String(mime || '').toLowerCase();
  if (m.includes('jpeg') || m.includes('jpg')) return 'jpg';
  if (m.includes('webp')) return 'webp';
  if (m.includes('png')) return 'png';
  return 'png';
}

function modelCandidates(configured, envList, fallbacks) {
  const list = [];
  if (configured) list.push(String(configured).trim());
  if (envList) list.push(...String(envList).split(',').map((s) => s.trim()).filter(Boolean));
  list.push(...fallbacks);
  return [...new Set(list.filter(Boolean))];
}

export function imageModelCandidates(config) {
  return modelCandidates(config?.imageModel, config?.env?.IMAGE_MODELS, [
    'gemini-2.5-flash-image',
    'gemini-3.1-flash-image',
    'gemini-3.1-flash-image-preview',
    'gemini-3.5-flash-image',
    'gemini-2.5-flash-image-preview',
  ]);
}

export async function generateImage(args = {}, { config, fetchImpl = globalThis.fetch } = {}) {
  const prompt = String(args.prompt || '').trim();
  if (!prompt) throw new Error('prompt is required.');
  const apiKey = geminiKeyFor(config, 'generate_image');
  const models = imageModelCandidates(config);
  const aspect = String(args.aspect_ratio || '').trim();

  const body = {
    contents: [{ role: 'user', parts: [{ text: aspect ? `${prompt}\n\nAspect ratio: ${aspect}` : prompt }] }],
  };

  const failures = [];
  for (const model of models) {
    let res;
    try {
      res = await fetchImpl(`${geminiBase(config)}/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(config.requestTimeoutMs || 90000),
      });
    } catch (err) {
      failures.push(`${model}: ${err?.message || err}`);
      continue;
    }
    const text = await res.text();
    if (!res.ok) {
      let detail = text.slice(0, 400);
      try {
        const parsed = JSON.parse(text);
        detail = parsed?.error?.message || detail;
      } catch {
        /* keep raw text */
      }
      failures.push(`${model}: HTTP ${res.status} ${detail}`);
      // Try the next model for unavailable/quota/transient failures.
      if ([400, 404, 429, 500, 502, 503, 504].includes(res.status)) continue;
      break;
    }
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error('Image generation returned invalid JSON.');
    }
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const imagePart = parts.find((p) => p?.inlineData?.data || p?.inline_data?.data);
    if (!imagePart) {
      const reason = data?.promptFeedback?.blockReason || data?.candidates?.[0]?.finishReason || 'no image data returned';
      throw new Error(`Image generation returned no image (${reason}). The prompt may have been blocked or the model is unavailable.`);
    }
    const inline = imagePart.inlineData || imagePart.inline_data;
    const mime = inline.mimeType || inline.mime_type || 'image/png';
    const ext = extensionForMime(mime);
    fs.mkdirSync(config.generatedDir, { recursive: true });
    const name = `image-${Date.now()}.${ext}`;
    const outPath = path.join(config.generatedDir, name);
    fs.writeFileSync(outPath, Buffer.from(inline.data, 'base64'));
    const rel = path.relative(config.workspaceRoot, outPath).split(path.sep).join('/');
    return `Image saved to ${rel} (${model}, ${ext.toUpperCase()})`;
  }
  throw new Error(`Image generation failed on all models. ${failures.join(' | ').slice(0, 1200)}`);
}
