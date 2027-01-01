// text_to_speech via Gemini TTS models (gemini-2.5-flash-preview-tts / gemini-3.1-flash-tts-preview).
// Saves a playable .wav (PCM wrapped) or native audio file under generated/.
import fs from 'node:fs';
import path from 'node:path';
import { geminiKeyFor, geminiBase } from './image.js';

function ttsModels(config) {
  const configured = String(config?.ttsModel || 'gemini-2.5-flash-preview-tts').trim();
  const extra = String(config?.env?.TTS_MODELS || '').split(',').map((s) => s.trim()).filter(Boolean);
  return [...new Set([configured, ...extra, 'gemini-2.5-flash-preview-tts', 'gemini-3.1-flash-tts-preview', 'gemini-3.5-flash-tts-preview', 'gemini-2.5-flash-tts'].filter(Boolean))];
}

function wavFromPcm(pcm, sampleRate = 24000, channels = 1, bitsPerSample = 16) {
  const header = Buffer.alloc(44);
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

function parseRate(mime) {
  const m = String(mime || '').match(/rate=(\d+)/);
  return m ? Number(m[1]) : 24000;
}

export async function textToSpeech(args = {}, { config, fetchImpl = globalThis.fetch } = {}) {
  const text = String(args.text || '').trim();
  if (!text) throw new Error('text is required.');
  if (text.length > 8000) throw new Error('text is too long for TTS (max 8000 chars). Split it into smaller parts.');
  const apiKey = geminiKeyFor(config, 'text_to_speech');
  const models = ttsModels(config);
  const voice = String(args.voice || 'Kore').trim() || 'Kore';
  const failures = [];
  for (const model of models) {
    let res;
    try {
      res = await fetchImpl(`${geminiBase(config)}/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          contents: [{ parts: [{ text }] }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
          },
        }),
        signal: AbortSignal.timeout(config.requestTimeoutMs || 90000),
      });
    } catch (err) {
      failures.push(`${model}: ${err?.message || err}`);
      continue;
    }
    const raw = await res.text();
    if (!res.ok) {
      let detail = raw.slice(0, 400);
      try {
        const parsed = JSON.parse(raw);
        detail = parsed?.error?.message || detail;
      } catch {
        /* keep raw */
      }
      failures.push(`${model}: HTTP ${res.status} ${detail}`);
      if ([400, 404, 429, 500, 502, 503, 504].includes(res.status)) continue;
      break;
    }
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      throw new Error('Text-to-speech returned invalid JSON.');
    }
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const audioPart = parts.find((p) => p?.inlineData?.data || p?.inline_data?.data);
    if (!audioPart) {
      failures.push(`${model}: no audio data returned`);
      continue;
    }
    const inline = audioPart.inlineData || audioPart.inline_data;
    const mime = String(inline.mimeType || inline.mime_type || 'audio/L16;codec=pcm;rate=24000');
    const bytes = Buffer.from(inline.data, 'base64');

    let buffer;
    let ext;
    if (/pcm|l16/i.test(mime)) {
      buffer = wavFromPcm(bytes, parseRate(mime));
      ext = 'wav';
    } else if (/mpeg|mp3/i.test(mime)) {
      buffer = bytes;
      ext = 'mp3';
    } else if (/wav/i.test(mime)) {
      buffer = bytes;
      ext = 'wav';
    } else if (/ogg/i.test(mime)) {
      buffer = bytes;
      ext = 'ogg';
    } else {
      buffer = bytes;
      ext = 'bin';
    }
    fs.mkdirSync(config.generatedDir, { recursive: true });
    const name = `speech-${Date.now()}.${ext}`;
    const outPath = path.join(config.generatedDir, name);
    fs.writeFileSync(outPath, buffer);
    const rel = path.relative(config.workspaceRoot, outPath).split(path.sep).join('/');
    return `Audio saved to ${rel} (${model}, voice ${voice}, ${ext.toUpperCase()})`;
  }
  throw new Error(`Text-to-speech unavailable on all models. ${failures.join(' | ').slice(0, 1200)}`);
}
