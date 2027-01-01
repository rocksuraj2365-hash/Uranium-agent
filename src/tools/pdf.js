// read_pdf / extract_text: dependency-free PDF text extraction (FlateDecode streams + Tj/TJ operators).
import fs from 'node:fs';
import zlib from 'node:zlib';
import { resolveSafePath, toRelative } from './sandbox.js';

function decodePdfString(raw) {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    const next = raw[++i];
    if (next === undefined) break;
    if (next === 'n') out += '\n';
    else if (next === 'r') out += '\r';
    else if (next === 't') out += '\t';
    else if (next === 'b') out += '\b';
    else if (next === 'f') out += '\f';
    else if (next === '(' || next === ')' || next === '\\') out += next;
    else if (next === '\n') continue;
    else if (next === '\r') {
      if (raw[i + 1] === '\n') i++;
      continue;
    } else if (/[0-7]/.test(next)) {
      let oct = next;
      for (let k = 0; k < 2 && /[0-7]/.test(raw[i + 1] || ''); k++) oct += raw[++i];
      out += String.fromCharCode(parseInt(oct, 8));
    } else out += next;
  }
  return out;
}

function decodeHexString(hex) {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '');
  const padded = clean.length % 2 ? `${clean}0` : clean;
  const bytes = Buffer.from(padded, 'hex');
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    const swapped = Buffer.alloc(bytes.length - 2);
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      swapped[i - 2] = bytes[i + 1];
      swapped[i - 1] = bytes[i];
    }
    return swapped.toString('utf16le');
  }
  return bytes.toString('latin1');
}

function extractFromContentStream(content) {
  let out = '';
  let lastWasText = false;
  const tokenRe = /\[((?:[^\[\]\\]|\\.)*)\]\s*TJ|\(((?:\\.|[^\\()])*)\)\s*(?:Tj|'|")|<([0-9A-Fa-f\s]+)>\s*(?:Tj|'|")|(T\*|Td|TD|ET|BT)/g;
  let m;
  while ((m = tokenRe.exec(content))) {
    if (m[1] !== undefined) {
      const inner = m[1];
      const strRe = /\(((?:\\.|[^\\()])*)\)|<([0-9A-Fa-f\s]+)>/g;
      let s;
      while ((s = strRe.exec(inner))) {
        out += s[1] !== undefined ? decodePdfString(s[1]) : decodeHexString(s[2]);
      }
      lastWasText = true;
    } else if (m[2] !== undefined) {
      out += decodePdfString(m[2]);
      lastWasText = true;
    } else if (m[3] !== undefined) {
      out += decodeHexString(m[3]);
      lastWasText = true;
    } else if (m[4] !== undefined) {
      if (m[4] === 'T*' || m[4] === 'Td' || m[4] === 'TD') {
        if (lastWasText) {
          out += '\n';
          lastWasText = false;
        }
      } else if (m[4] === 'ET') {
        if (out && !out.endsWith('\n')) out += '\n';
        lastWasText = false;
      }
    }
  }
  return out;
}

export function extractPdfText(buffer) {
  const raw = Buffer.isBuffer(buffer) ? buffer.toString('latin1') : String(buffer);
  if (!raw.includes('%PDF')) throw new Error('File does not look like a PDF.');
  const streams = [];
  const streamRe = /stream\r?\n/g;
  let match;
  while ((match = streamRe.exec(raw))) {
    const start = match.index + match[0].length;
    const end = raw.indexOf('endstream', start);
    if (end === -1) break;
    const dictStart = raw.lastIndexOf('<<', match.index);
    const dict = dictStart !== -1 ? raw.slice(dictStart, match.index) : '';
    const data = raw.slice(start, end).replace(/\r?\n$/, '');
    streamRe.lastIndex = end;
    if (/\/Image|\/DCTDecode|\/JPXDecode|\/Subtype\s*\/Image/.test(dict)) continue;
    let decoded = null;
    if (/\/FlateDecode/.test(dict)) {
      try {
        decoded = zlib.inflateSync(Buffer.from(data, 'latin1')).toString('latin1');
      } catch {
        try {
          decoded = zlib.inflateRawSync(Buffer.from(data, 'latin1')).toString('latin1');
        } catch {
          decoded = null;
        }
      }
    } else if (!/\/Filter/.test(dict)) {
      decoded = data;
    }
    if (decoded && /(?:BT|Tj|TJ)/.test(decoded)) streams.push(decoded);
  }

  let text = streams.map(extractFromContentStream).join('\n');
  text = text
    .replace(/\u0000/g, '')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text;
}

export function readPdf(root, { path: relPath, max_chars } = {}) {
  const abs = resolveSafePath(root, relPath, { mustExist: true });
  const stat = fs.statSync(abs);
  if (stat.isDirectory()) throw new Error(`"${relPath}" is a directory.`);
  if (stat.size > 15 * 1024 * 1024) throw new Error('PDF is too large (max 15MB).');
  const text = extractPdfText(fs.readFileSync(abs));
  if (!text) {
    throw new Error(`No extractable text found in ${toRelative(root, abs)}. It may be a scanned/image-only PDF.`);
  }
  const max = Math.max(500, Math.min(Number(max_chars) || 20000, 60000));
  const body = text.slice(0, max);
  return `File: ${toRelative(root, abs)}\n\n${body}${text.length > max ? `\n\n... [truncated ${text.length - max} chars]` : ''}`;
}

export function extractText(root, { path: relPath, max_chars } = {}) {
  const abs = resolveSafePath(root, relPath, { mustExist: true });
  const stat = fs.statSync(abs);
  if (stat.isDirectory()) throw new Error(`"${relPath}" is a directory.`);
  const max = Math.max(500, Math.min(Number(max_chars) || 20000, 60000));
  if (stat.size > 15 * 1024 * 1024) throw new Error('File is too large (max 15MB).');
  const head = Buffer.alloc(Math.min(stat.size, 5));
  const fd = fs.openSync(abs, 'r');
  try {
    fs.readSync(fd, head, 0, head.length, 0);
  } finally {
    fs.closeSync(fd);
  }
  if (head.toString('latin1').startsWith('%PDF')) return readPdf(root, { path: relPath, max_chars: max });
  if (stat.size > 2 * 1024 * 1024) throw new Error('Text file is too large (max 2MB).');
  const content = fs.readFileSync(abs, 'utf8');
  if (content.includes('\0')) throw new Error('Binary file — extract_text supports text files and PDFs.');
  return content.length > max ? `${content.slice(0, max)}\n... [truncated ${content.length - max} chars]` : content;
}
