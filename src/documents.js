import mammoth from 'mammoth/mammoth.browser.js';
import { Document, Packer, Paragraph, PageBreak } from 'docx';
import ExcelJS from 'exceljs/dist/exceljs.min.js';
import PptxGenJS from 'pptxgenjs';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { addCanvas, closeRendered, extractText, openRendered, pdfOutput, renderPage } from './pdf.js';
import { imageCanvas } from './images.js';
import { basename, bytes, canvasBlob, output, zipped } from './common.js';

const htmlEscape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const htmlDocument = content => '<!doctype html><html lang="en"><meta charset="utf-8"><title>Converted document</title><body>' + content + '</body></html>';
const parse = (text, type = 'application/xml') => new DOMParser().parseFromString(text, type);
const nodes = (parent, name) => [...(parent?.getElementsByTagNameNS('*', name) || [])];
const node = (parent, name) => nodes(parent, name)[0];
const safeHtml = html => DOMPurify.sanitize(html, {
  USE_PROFILES: { html: true },
  FORBID_TAGS: ['audio', 'video', 'source', 'track', 'link', 'meta', 'img', 'style', 'form'],
  FORBID_ATTR: ['style', 'src', 'srcset', 'background'],
});

async function packaged(file, filter) {
  let total = 0;
  return unzipSync(await bytes(file), {
    filter({ name, originalSize }) {
      if (!filter(name)) return false;
      total += originalSize;
      if (total > 120 * 1024 * 1024) throw new Error('The document expands beyond 120 MB.');
      return true;
    },
  });
}

function textFromHtml(html) {
  const body = parse(safeHtml(html), 'text/html').body;
  for (const line of body.querySelectorAll('br')) line.replaceWith('\n');
  for (const block of body.querySelectorAll('p,h1,h2,h3,h4,h5,h6,li,div,section,tr,blockquote,pre')) block.append('\n');
  return body.textContent.trim().replace(/\n{3,}/g, '\n\n');
}

async function epubHtml(file) {
  const contents = await packaged(file, name => /\.(?:xml|opf|x?html?)$/i.test(name));
  const xml = contents['META-INF/container.xml'];
  if (!xml) throw new Error('This EPUB has no reading order.');
  const epubRoot = node(parse(strFromU8(xml)), 'rootfile')?.getAttribute('full-path');
  if (!epubRoot || !contents[epubRoot]) throw new Error('The EPUB book manifest was not found.');
  const manifest = parse(strFromU8(contents[epubRoot]));
  const links = new Map(nodes(manifest, 'item').map(item => [item.getAttribute('id'), item.getAttribute('href')]));
  const sections = nodes(manifest, 'itemref').map(item => {
    const href = links.get(item.getAttribute('idref'));
    if (!href) return '';
    const resolved = new URL(href, 'https://epub.invalid/' + epubRoot);
    const path = decodeURIComponent(resolved.pathname.slice(1));
    if (resolved.origin !== 'https://epub.invalid' || !contents[path]) return '';
    return safeHtml(strFromU8(contents[path]));
  });
  return sections.join('\n<hr>\n');
}

async function plainPdf(text, name) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const normalized = text.replace(/\r\n?/g, '\n').replaceAll('\t', '    ');
  let selectable = true;
  try { font.encodeText(normalized.replaceAll('\n', '')); } catch { selectable = false; }
  if (selectable) {
    const size = 12;
    const margin = 48;
    const width = 595;
    const height = 842;
    const lineHeight = 17;
    let page = pdf.addPage([width, height]);
    let y = height - margin;
    for (const line of normalized.split('\n')) {
      let remaining = line;
      do {
        let fit = Math.min(remaining.length, 200);
        while (fit > 1 && font.widthOfTextAtSize(remaining.slice(0, fit), size) > width - 2 * margin) fit--;
        if (fit < remaining.length && remaining.lastIndexOf(' ', fit) > 0) fit = remaining.lastIndexOf(' ', fit);
        if (y < margin) {
          page = pdf.addPage([width, height]);
          y = height - margin;
        }
        page.drawText(remaining.slice(0, fit), { x: margin, y, font, size, color: rgb(.13, .16, .13) });
        y -= lineHeight;
        remaining = remaining.slice(fit).trimStart();
      } while (remaining.length);
    }
    return pdfOutput(pdf, name);
  }
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 1273;
  const ctx = canvas.getContext('2d');
  const lineHeight = 30;
  const margin = 74;
  const lineWidth = canvas.width - 2 * margin;
  function clear() {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#202820';
    ctx.font = '21px sans-serif';
  }
  clear();
  let y = margin + lineHeight;
  async function line(value) {
    if (y > canvas.height - margin) {
      await addCanvas(pdf, canvas, { width: 595, height: 842 }, .9);
      clear();
      y = margin + lineHeight;
    }
    ctx.fillText(value, margin, y);
    y += lineHeight;
  }
  for (const paragraph of text.replace(/\r\n?/g, '\n').split('\n')) {
    let remaining = paragraph.replaceAll('\t', '    ');
    while (ctx.measureText(remaining).width > lineWidth) {
      let fit = Math.min(remaining.length, 180);
      while (fit > 1 && ctx.measureText(remaining.slice(0, fit)).width > lineWidth) fit--;
      const space = remaining.lastIndexOf(' ', fit);
      if (space > 0) fit = space;
      await line(remaining.slice(0, fit));
      remaining = remaining.slice(fit).trimStart();
    }
    await line(remaining);
  }
  await addCanvas(pdf, canvas, { width: 595, height: 842 }, .9);
  return pdfOutput(pdf, name);
}

async function wordOutput(pages, name) {
  const paragraphs = pages.flatMap((page, index) => [
    ...(index ? [new Paragraph({ children: [new PageBreak()] })] : []),
    ...page.split('\n').map(line => new Paragraph(line)),
  ]);
  const document = new Document({ sections: [{ children: paragraphs }] });
  return output(await Packer.toBlob(document), name + '.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
}

async function convertDoc(file, format) {
  const name = basename(file.name);
  const ext = file.name.split('.').at(-1).toLowerCase();
  let html;
  let text;
  if (ext === 'docx') {
    await packaged(file, () => true);
    const input = { arrayBuffer: await file.arrayBuffer() };
    if (format === 'TXT' || format === 'PDF') text = (await mammoth.extractRawText(input)).value;
    else html = (await mammoth.convertToHtml(input, { externalFileAccess: false })).value;
  } else if (ext === 'epub') html = await epubHtml(file);
  else {
    const source = await file.text();
    if (ext === 'md' || ext === 'markdown') html = await marked.parse(source);
    else if (ext === 'html' || ext === 'htm') html = source;
    else text = source;
  }
  if (format === 'HTML') return output(htmlDocument(html === undefined ? '<pre>' + htmlEscape(text) + '</pre>' : safeHtml(html)), name + '.html', 'text/html;charset=utf-8');
  text ??= textFromHtml(html);
  if (format === 'PDF') return plainPdf(text, name);
  if (format === 'DOCX') return wordOutput([text], name);
  return output(text, name + '.txt', 'text/plain;charset=utf-8');
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let value = '';
  let quoted = false;
  let afterQuote = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { value += '"'; i++; }
      else if (char === '"') { quoted = false; afterQuote = true; }
      else value += char;
    } else if (char === ',' || char === '\n' || char === '\r') {
      row.push(value);
      value = '';
      afterQuote = false;
      if (char !== ',') {
        rows.push(row);
        row = [];
        if (char === '\r' && text[i + 1] === '\n') i++;
      }
    } else if (char === '"' && !value && !afterQuote) quoted = true;
    else if (afterQuote || char === '"') throw new Error('Invalid CSV quoting.');
    else value += char;
  }
  if (quoted) throw new Error('The CSV contains an unclosed quote.');
  if (value || row.length || afterQuote) rows.push([...row, value]);
  return rows;
}

function jsonRows(value) {
  const data = Array.isArray(value) ? value : [value];
  if (data.every(item => Array.isArray(item))) return data;
  if (data.every(item => item && typeof item === 'object' && !Array.isArray(item))) {
    const headers = [...new Set(data.flatMap(Object.keys))];
    return [headers, ...data.map(item => headers.map(header => Object.hasOwn(item, header) ? item[header] : null))];
  }
  return data.map(item => [item]);
}

function xmlObject(element) {
  const children = [...element.children];
  const attributes = Object.fromEntries([...element.attributes].map(attr => [attr.name, attr.value]));
  if (!children.length && !Object.keys(attributes).length) return element.textContent;
  const data = Object.create(null);
  for (const child of children) {
    const value = xmlObject(child);
    if (!(child.tagName in data)) data[child.tagName] = [];
    data[child.tagName].push(value);
  }
  for (const key of Object.keys(data)) if (data[key].length === 1) data[key] = data[key][0];
  if (Object.keys(attributes).length) data['@attributes'] = attributes;
  const direct = [...element.childNodes].filter(child => child.nodeType === 3 || child.nodeType === 4).map(child => child.textContent).join('').trim();
  if (direct) data['#text'] = direct;
  return data;
}

function cellText(value) {
  if (value == null) return '';
  if (value instanceof Date) return value.toISOString();
  if (typeof value !== 'object') return String(value);
  if ('formula' in value || 'sharedFormula' in value) return cellText(value.result);
  if (Array.isArray(value.richText)) return value.richText.map(part => part.text).join('');
  if (value.text) return value.text;
  return JSON.stringify(value);
}

async function tableOutput(rows, format, name) {
  if (format === 'XLSX') {
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet('Sheet 1');
    for (const row of rows) sheet.addRow(row.map(cell => typeof cell === 'object' && cell !== null ? cellText(cell) : cell));
    return output(await book.xlsx.writeBuffer(), name + '.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  }
  if (format === 'JSON') {
    let [headers = [], ...data] = rows;
    headers = headers.map(cellText);
    const objects = headers.length && headers.every(Boolean) && new Set(headers).size === headers.length
      ? data.map(row => Object.fromEntries(headers.map((header, index) => [header, row[index] ?? '']))) : rows;
    return output(JSON.stringify(objects, null, 2), name + '.json', 'application/json');
  }
  if (format === 'PDF') return plainPdf(rows.map(row => row.map(cellText).join('   |   ')).join('\n'), name);
  const csv = rows.map(row => row.map(value => {
    let text = cellText(value);
    if (typeof value !== 'number' && /^[\s]*[=+\-@]/.test(text) && !/^-?\d+(?:\.\d+)?$/.test(text)) text = "'" + text;
    return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
  }).join(',')).join('\r\n');
  return output(csv, name + '.csv', 'text/csv;charset=utf-8');
}

async function convertTable(file, format) {
  const name = basename(file.name);
  const ext = file.name.split('.').at(-1).toLowerCase();
  let rows;
  if (ext === 'xlsx') {
    await packaged(file, () => true);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await file.arrayBuffer());
    const sheet = book.worksheets[0];
    if (!sheet) throw new Error('No worksheets found.');
    const columns = Math.min(sheet.columnCount, 500);
    if (sheet.rowCount > 100000 || sheet.columnCount > columns || sheet.rowCount * columns > 2_000_000) {
      throw new Error('The first sheet is too large to convert.');
    }
    rows = [];
    for (let i = 1; i <= sheet.rowCount; i++) {
      const row = sheet.getRow(i);
      rows.push(Array.from({ length: columns }, (_, index) => {
        const value = row.getCell(index + 1).value;
        return typeof value === 'object' ? cellText(value) : value;
      }));
    }
  } else {
    const text = await file.text();
    if (ext === 'json') rows = jsonRows(JSON.parse(text));
    else if (ext === 'xml') {
      if (/<!DOCTYPE/i.test(text)) throw new Error('XML with a document type declaration is unsupported.');
      const root = parse(text).documentElement;
      if (!root || root.localName === 'parsererror' || root.querySelector('parsererror')) throw new Error('Could not read this XML.');
      const data = { [root.tagName]: xmlObject(root) };
      if (format === 'JSON') return output(JSON.stringify(data, null, 2), name + '.json', 'application/json');
      rows = jsonRows(data);
    } else rows = parseCsv(text.replace(/^\ufeff/, ''));
  }
  return tableOutput(rows, format, name);
}

async function powerpoint(canvases, name) {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  for await (const canvas of canvases) {
    const slide = pptx.addSlide();
    const scale = Math.min(13.333 / canvas.width, 7.5 / canvas.height);
    const w = canvas.width * scale;
    const h = canvas.height * scale;
    slide.addImage({ data: canvas.toDataURL('image/png'), x: (13.333 - w) / 2, y: (7.5 - h) / 2, w, h });
  }
  return output(await pptx.write({ outputType: 'blob' }), name + '.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
}

async function* inputCanvases(files) {
  for (const file of files) yield await imageCanvas(file);
}

async function* slideshow(file) {
  const contents = await packaged(file, name => name.startsWith('ppt/'));
  if (!contents['ppt/presentation.xml']) throw new Error('This file is missing a PowerPoint presentation.');
  const relationship = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const presentation = parse(strFromU8(contents['ppt/presentation.xml']));
  const size = node(presentation, 'sldSz');
  const width = Number(size?.getAttribute('cx')) || 12192000;
  const height = Number(size?.getAttribute('cy')) || 6858000;
  const slidePaths = Object.keys(contents).filter(path => /^ppt\/slides\/slide\d+\.xml$/.test(path));
  const relationships = (path, base) => new Map(nodes(
    contents[path] && parse(strFromU8(contents[path])), 'Relationship'
  ).filter(link => link.getAttribute('TargetMode') !== 'External').map(link => [
    link.getAttribute('Id'), new URL(link.getAttribute('Target'), 'https://slides.invalid/' + base).pathname.slice(1),
  ]));
  const paths = relationships('ppt/_rels/presentation.xml.rels', 'ppt/presentation.xml');
  const ordered = nodes(presentation, 'sldId').map(item => paths.get(item.getAttributeNS(relationship, 'id'))).filter(path => contents[path]);
  if (!ordered.length) ordered.push(...slidePaths.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })));
  if (!ordered.length || ordered.length > 100) throw new Error('Choose a PowerPoint file with 1–100 slides.');
  for (const path of ordered) {
    const slide = parse(strFromU8(contents[path]));
    const links = relationships('ppt/slides/_rels/' + path.split('/').at(-1) + '.rels', path);
    const canvas = document.createElement('canvas');
    const scale = 1280 / Math.max(width, height);
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (const shape of node(slide, 'spTree')?.children || []) {
      const position = node(node(shape, 'xfrm'), 'off');
      const extent = node(node(shape, 'xfrm'), 'ext');
      const x = position ? Number(position.getAttribute('x')) * scale : 35;
      const y = position ? Number(position.getAttribute('y')) * scale : 40;
      const w = extent ? Number(extent.getAttribute('cx')) * scale : canvas.width - 70;
      const h = extent ? Number(extent.getAttribute('cy')) * scale : canvas.height - 80;
      if (shape.localName === 'pic') {
        const target = links.get(node(shape, 'blip')?.getAttributeNS(relationship, 'embed'));
        if (!target || !contents[target] || !/\.(png|jpe?g|webp|gif|bmp)$/i.test(target)) continue;
        const image = await createImageBitmap(new Blob([contents[target]])).catch(() => null);
        if (image) { ctx.drawImage(image, x, y, w, h); image.close(); }
        continue;
      }
      let baseline = y;
      for (const paragraph of nodes(node(shape, 'txBody'), 'p')) {
        const text = nodes(paragraph, 't').map(element => element.textContent).join('');
        const points = Number(node(paragraph, 'rPr')?.getAttribute('sz')) / 100 || 19;
        const fontSize = Math.max(11, points * 12700 * scale);
        ctx.fillStyle = '#202820';
        ctx.font = fontSize + 'px sans-serif';
        let line = '';
        for (const word of text.split(/\s+/)) {
          const next = line ? line + ' ' + word : word;
          if (line && ctx.measureText(next).width > w - 10) {
            baseline += fontSize * 1.18;
            ctx.fillText(line, x + 5, baseline, Math.max(1, w - 10));
            line = word;
          } else line = next;
        }
        baseline += fontSize * 1.24;
        ctx.fillText(line, x + 5, baseline, Math.max(1, w - 10));
      }
    }
    yield canvas;
  }
}

function epub(pages, name) {
  const body = pages.map((page, index) => '<section><h2>Page ' + (index + 1) + '</h2><pre>' + htmlEscape(page) + '</pre></section>').join('');
  const publication = 'urn:uuid:' + crypto.randomUUID();
  const publicationFiles = {
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': strToU8('<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'),
    'book.opf': strToU8('<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">' + publication + '</dc:identifier><dc:title>' + htmlEscape(name) + '</dc:title><dc:language>und</dc:language><meta property="dcterms:modified">' + new Date().toISOString().replace(/\.\d+Z$/, 'Z') + '</meta></metadata><manifest><item id="book" href="book.xhtml" media-type="application/xhtml+xml"/><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/></manifest><spine><itemref idref="book"/></spine></package>'),
    'book.xhtml': strToU8('<html xmlns="http://www.w3.org/1999/xhtml"><head><title>' + htmlEscape(name) + '</title></head><body>' + body + '</body></html>'),
    'nav.xhtml': strToU8('<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Contents</title></head><body><nav epub:type="toc"><ol><li><a href="book.xhtml">Start</a></li></ol></nav></body></html>'),
  };
  return output(zipSync(publicationFiles), name + '.epub', 'application/epub+zip');
}

async function fromPdf(file, format) {
  const name = basename(file.name);
  const pdf = await openRendered(file);
  try {
    if (format === 'PPTX') {
      async function* pages() {
        for (let i = 0; i < pdf.numPages; i++) yield (await renderPage(pdf, i)).canvas;
      }
      if (pdf.numPages > 100) throw new Error('Convert up to 100 pages at a time.');
      return await powerpoint(pages(), name);
    }
    if (format === 'XLSX') {
      const rows = [];
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const { items } = await page.getTextContent();
        const groups = [];
        for (const item of items.filter(item => item.str?.trim()).sort((a, b) => b.transform[5] - a.transform[5])) {
          if (!groups.length || groups.at(-1)[0].transform[5] - item.transform[5] > 3) groups.push([]);
          groups.at(-1).push(item);
        }
        for (const group of groups) {
          const cells = [];
          let previous;
          for (const item of group.sort((a, b) => a.transform[4] - b.transform[4])) {
            if (!previous || item.transform[4] - previous.transform[4] - previous.width > Math.max(8, item.height)) cells.push(item.str.trim());
            else cells[cells.length - 1] += ' ' + item.str.trim();
            previous = item;
          }
          rows.push(cells);
        }
      }
      if (!rows.length) throw new Error('No selectable text found. Try Searchable PDF first.');
      return tableOutput(rows, format, name);
    }
    const pages = await extractText(pdf);
    if (!pages.some(page => page.trim())) throw new Error('No selectable text found. Try Searchable PDF first.');
    if (format === 'DOCX') return wordOutput(pages, name);
    if (format === 'EPUB') return epub(pages, name);
    if (format === 'HTML') return output(htmlDocument(pages.map(page => '<section><pre>' + htmlEscape(page) + '</pre></section>').join('\n')), name + '.html', 'text/html;charset=utf-8');
    return output(pages.join('\n\f\n'), name + '.txt', 'text/plain;charset=utf-8');
  } finally {
    await closeRendered(pdf);
  }
}

export async function documentTool(id, files, options) {
  const file = files[0];
  const name = basename(file.name);
  const format = options.format;
  if (id === 'doc') return convertDoc(file, format);
  if (id === 'table') return convertTable(file, format);
  if (id === 'pdf-doc') return fromPdf(file, format);
  if (id === 'image-slides') return powerpoint(inputCanvases(files), files.length === 1 ? name : 'slides');
  const pdf = format === 'PDF' ? await PDFDocument.create() : null;
  const entries = [];
  for await (const canvas of slideshow(file)) {
    if (pdf) await addCanvas(pdf, canvas, { width: canvas.width * .75, height: canvas.height * .75 }, .9);
    else {
      const jpg = format === 'JPG';
      entries.push(output(await canvasBlob(canvas, jpg ? 'image/jpeg' : 'image/png'), name + '-' + (entries.length + 1) + (jpg ? '.jpg' : '.png')));
    }
  }
  if (pdf) return pdfOutput(pdf, name);
  return entries.length === 1 ? entries[0] : zipped(entries, name + '-slides.zip');
}
