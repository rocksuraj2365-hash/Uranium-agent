// Optional generate_image tool. Works only on xAI Grok when ENABLE_IMAGE_TOOL=1; otherwise returns a skip notice.
import fs from 'node:fs';
import path from 'node:path';

export async function generateImage(args = {}, { config, fetchImpl = globalThis.fetch } = {}) {
  if (!config?.enableImageTool) {
    return 'generate_image skipped: image generation is disabled. Set ENABLE_IMAGE_TOOL=1 in .env (xAI Grok only) to enable it.';
  }
  if (!config.provider || config.provider.provider !== 'grok') {
    return 'generate_image skipped: the current provider does not support image generation here. Use xAI Grok with ENABLE_IMAGE_TOOL=1.';
  }
  const prompt = String(args.prompt || '').trim();
  if (!prompt) throw new Error('prompt is required.');

  const res = await fetchImpl(`${config.provider.baseUrl}/images/generations`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.provider.apiKey}`,
    },
    body: JSON.stringify({ model: config.imageModel || 'grok-2-image-1212', prompt, n: 1, response_format: 'b64_json' }),
    signal: AbortSignal.timeout(config.requestTimeoutMs || 90000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Image generation failed (HTTP ${res.status}): ${text.slice(0, 300)}`);
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Image generation returned invalid JSON.');
  }
  const item = data?.data?.[0];
  const b64 = item?.b64_json;
  fs.mkdirSync(config.generatedDir, { recursive: true });
  const name = `image-${Date.now()}.png`;
  const outPath = path.join(config.generatedDir, name);
  if (b64) {
    fs.writeFileSync(outPath, Buffer.from(b64, 'base64'));
    return `Image saved to ${path.relative(config.workspaceRoot, outPath)}`;
  }
  if (item?.url) return `Image generated at: ${item.url}`;
  return 'Image generation returned no image data.';
}
