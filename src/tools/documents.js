// create_document: writes valid PDF / DOCX / XLSX / MD files into the workspace generated/ folder.
import fs from 'node:fs';
import path from 'node:path';
import { createZip } from './zip.js';

const FORMATS = { pdf: 'pdf', docx: 'docx', xlsx: 'xlsx', md: 'md', markdown: 'md', txt: 'txt' };

function xmlEscape(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function pdfEscape(value) {
  return String(value ?? '')
    .replace(/[^\x20-\x7e]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapLine(line, width = 92) {
  const text = String(line ?? '');
  if (text.length <= width) return [text];
  const out = [];
  let rest = text;
  while (rest.length > width) {
    let cut = rest.lastIndexOf(' ', width);
    if (cut < width * 0.5) cut = width;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut).replace(/^\s+/, '');
  }
  if (rest) out.push(rest);
  return out;
}

export function buildPdf({ title = '', content = '' } = {}) {
  const rawLines = [];
  if (title) rawLines.push(`# ${title}`, '');
  rawLines.push(...String(content || '').split(/\r?\n/));
  const lines = [];
  for (const raw of rawLines) {
    const clean = raw.replace(/\t/g, '    ');
    const wrapped = wrapLine(clean.length ? clean : ' ');
    for (const l of wrapped) lines.push(l);
  }
  if (lines.length === 0) lines.push(' ');
  const linesPerPage = 48;
  const pages = [];
  for (let i = 0; i < lines.length; i += linesPerPage) pages.push(lines.slice(i, i + linesPerPage));

  const objects = [];
  const pageCount = pages.length;
  // 1 catalog, 2 pages, 3 font, then per page: page object + content object
  const pageIds = pages.map((_, i) => 4 + i * 2);
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageCount} >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  pages.forEach((pageLines, i) => {
    const pageId = pageIds[i];
    const contentId = pageId + 1;
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`;
    const ops = ['BT', '/F1 11 Tf', '15 TL', '50 792 Td'];
    pageLines.forEach((line, idx) => {
      if (idx > 0) ops.push('T*');
      ops.push(`(${pdfEscape(line)}) Tj`);
    });
    ops.push('ET');
    const stream = ops.join('\n');
    objects[contentId] = `<< /Length ${Buffer.byteLength(stream, 'ascii')} >>\nstream\n${stream}\nendstream`;
  });

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = Buffer.byteLength(pdf, 'ascii');
    pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xrefStart = Buffer.byteLength(pdf, 'ascii');
  pdf += `xref\n0 ${objects.length}\n`;
  pdf += '0000000000 65535 f \n';
  for (let id = 1; id < objects.length; id++) {
    pdf += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(pdf, 'ascii');
}

export function buildDocx({ title = '', content = '' } = {}) {
  const paragraphs = [];
  const addPara = (text, { bold = false, size = 22, bullet = false } = {}) => {
    const runs = [];
    if (bullet) runs.push(`<w:r><w:t xml:space="preserve">• </w:t></w:r>`);
    runs.push(
      `<w:r><w:rPr>${bold ? '<w:b/>' : ''}<w:sz w:val="${size}"/></w:rPr><w:t xml:space="preserve">${xmlEscape(text)}</w:t></w:r>`
    );
    paragraphs.push(`<w:p>${runs.join('')}</w:p>`);
  };
  if (title) addPara(title, { bold: true, size: 36 });
  for (const raw of String(content || '').split(/\r?\n/)) {
    const line = raw.trimEnd();
    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    if (heading) addPara(heading[2], { bold: true, size: heading[1].length === 1 ? 32 : 28 });
    else if (/^\s*[-*]\s+/.test(line)) addPara(line.replace(/^\s*[-*]\s+/, ''), { bullet: true });
    else addPara(line);
  }
  if (paragraphs.length === 0) addPara('');

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`;
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
  return createZip([
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: rels },
    { name: 'word/document.xml', data: documentXml },
  ]);
}

function columnName(index) {
  let n = index + 1;
  let name = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

function sheetXml(rows) {
  const body = (rows || [])
    .map((row, r) => {
      const cells = (Array.isArray(row) ? row : [row])
        .map((value, c) => {
          const ref = `${columnName(c)}${r + 1}`;
          if (value === null || value === undefined || value === '') return '';
          if (typeof value === 'number' && Number.isFinite(value)) {
            return `<c r="${ref}"><v>${value}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
        })
        .join('');
      return `<row r="${r + 1}">${cells}</row>`;
    })
    .join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`;
}

export function buildXlsx({ title = '', content = '', sheets } = {}) {
  let list = Array.isArray(sheets) && sheets.length ? sheets : null;
  if (!list) {
    const rows = String(content || '')
      .split(/\r?\n/)
      .filter((l) => l.trim() !== '')
      .map((line) => (line.includes('\t') ? line.split('\t') : line.split(',').map((c) => c.trim())));
    list = [{ name: title || 'Sheet1', rows }];
  }
  list = list.slice(0, 10).map((s, i) => ({
    name: String(s?.name || `Sheet${i + 1}`).replace(/[\\/?*[\]:]/g, '').slice(0, 31) || `Sheet${i + 1}`,
    rows: Array.isArray(s?.rows) ? s.rows : [],
  }));

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${list
    .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
    .join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${list
    .map((s, i) => `<sheet name="${xmlEscape(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
    .join('')}</sheets></workbook>`;
  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list
    .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
    .join('')}<Relationship Id="rId${list.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs></styleSheet>`;

  const files = [
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: rels },
    { name: 'xl/workbook.xml', data: workbook },
    { name: 'xl/_rels/workbook.xml.rels', data: workbookRels },
    { name: 'xl/styles.xml', data: styles },
  ];
  list.forEach((s, i) => files.push({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s.rows) }));
  return createZip(files);
}

function safeFileName(name, ext) {
  const base = path
    .basename(String(name || '').trim())
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+/, '')
    .slice(0, 80);
  const stem = base.replace(/\.[a-z0-9]+$/i, '') || `document-${Date.now()}`;
  return `${stem}.${ext}`;
}

export function createDocument(args = {}, { config } = {}) {
  if (!config?.generatedDir) throw new Error('generatedDir is not configured.');
  const requested = String(args.format || '').toLowerCase().trim();
  let format = FORMATS[requested];
  if (!format && args.filename) {
    const ext = path.extname(String(args.filename)).slice(1).toLowerCase();
    format = FORMATS[ext];
  }
  if (!format) throw new Error('format must be one of: pdf, docx, xlsx, md.');
  if (format === 'txt') format = 'md';

  const title = String(args.title || '').trim();
  const content = typeof args.content === 'string' ? args.content : '';
  if (!content && !title && !Array.isArray(args.sheets)) {
    throw new Error('content (or title/sheets) is required.');
  }

  let buffer;
  let ext = format;
  if (format === 'pdf') buffer = buildPdf({ title, content });
  else if (format === 'docx') buffer = buildDocx({ title, content });
  else if (format === 'xlsx') buffer = buildXlsx({ title, content, sheets: args.sheets });
  else buffer = Buffer.from(`${title ? `# ${title}\n\n` : ''}${content}\n`, 'utf8');

  fs.mkdirSync(config.generatedDir, { recursive: true });
  const name = safeFileName(args.filename, ext);
  const abs = path.resolve(config.generatedDir, name);
  if (path.relative(path.resolve(config.generatedDir), abs).startsWith('..')) {
    throw new Error('Invalid file name.');
  }
  fs.writeFileSync(abs, buffer);
  const rel = path.relative(config.workspaceRoot, abs).split(path.sep).join('/');
  return `Created ${format.toUpperCase()} (${buffer.length} bytes): ${rel}`;
}
