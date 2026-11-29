import { PDFArray, PDFCheckBox, PDFDocument, PDFDropdown, PDFName, PDFOptionList, PDFRadioGroup, PDFTextField, StandardFonts, degrees, rgb } from 'pdf-lib';
import * as renderer from 'pdfjs-dist';
import { createWorker } from 'tesseract.js';
import { basename, bytes, canvasBlob, output, zipped } from './common.js';
import { imageCanvas } from './images.js';

const asset = filename => new URL('./' + filename, import.meta.url).href;
renderer.GlobalWorkerOptions.workerSrc = asset('pdf.worker.min.mjs');
const white = rgb(1, 1, 1);
const ink = rgb(.13, .16, .13);
const watermarkKey = PDFName.of('Anything2PNGWatermark');

const tasks = new WeakMap();

export async function openRendered(file) {
  const task = renderer.getDocument({
    data: await bytes(file), isEvalSupported: false, enableXfa: false,
    wasmUrl: asset('pdf-wasm/'), cMapUrl: asset('cmaps/'), cMapPacked: true,
    standardFontDataUrl: asset('standard_fonts/'),
  });
  try {
    const document = await task.promise;
    tasks.set(document, task);
    return document;
  } catch (error) {
    await task.destroy();
    throw error;
  }
}

export async function closeRendered(document) {
  const task = tasks.get(document);
  if (!task) return;
  tasks.delete(document);
  await task.destroy();
}

export function pageIndexes(expression, count, firstOnly = false) {
  if (!expression?.trim()) return Array.from({ length: firstOnly ? Math.min(1, count) : count }, (_, i) => i);
  const indexes = [];
  for (const item of expression.split(',')) {
    const match = /^(\d+)(?:\s*[-–]\s*(\d+))?$/.exec(item.trim());
    if (!match) throw new Error('Enter pages like 1, 3–5.');
    const start = Number(match[1]);
    const end = Number(match[2] || match[1]);
    if (start < 1 || end < 1 || start > count || end > count) throw new Error('This PDF has ' + count + ' pages.');
    const step = end < start ? -1 : 1;
    for (let page = start; ; page += step) {
      indexes.push(page - 1);
      if (indexes.length > 500) throw new Error('Select up to 500 pages.');
      if (page === end) break;
    }
  }
  return indexes;
}

export async function renderPage(document, index, scale = 1.5) {
  const page = await document.getPage(index + 1);
  const size = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(scale, 2200 / Math.max(size.width, size.height)) });
  const canvas = globalThis.document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(viewport.width));
  canvas.height = Math.max(1, Math.ceil(viewport.height));
  await page.render({ canvas, viewport, annotationMode: renderer.AnnotationMode.ENABLE }).promise;
  return { canvas, size, page };
}

export async function previewPage(file, page) {
  const document = await openRendered(file);
  try {
    if (!Number.isInteger(page) || page < 1 || page > document.numPages) throw new Error('This PDF has ' + document.numPages + ' pages.');
    return (await renderPage(document, page - 1, 1)).canvas;
  } finally {
    await closeRendered(document);
  }
}

export async function thumbnails(file, expression) {
  const document = await openRendered(file);
  try {
    const indexes = pageIndexes(expression, document.numPages);
    if (indexes.length > 60) throw new Error('Preview up to 60 pages. Enter a page range to preview fewer.');
    const previews = [];
    for (const index of indexes) {
      const { canvas } = await renderPage(document, index, .22);
      canvas.setAttribute('aria-label', 'Preview of page ' + (index + 1));
      previews.push({ page: index + 1, canvas });
    }
    return previews;
  } finally {
    await closeRendered(document);
  }
}

export async function addCanvas(pdf, canvas, size, jpegQuality) {
  const image = jpegQuality
    ? await pdf.embedJpg(await bytes(await canvasBlob(canvas, 'image/jpeg', jpegQuality)))
    : await pdf.embedPng(await bytes(await canvasBlob(canvas)));
  const dimensions = size ? [size.width, size.height] : [canvas.width, canvas.height].map(value => value * Math.min(1, 842 / Math.max(canvas.width, canvas.height)));
  const page = pdf.addPage(dimensions);
  page.drawImage(image, { x: 0, y: 0, width: dimensions[0], height: dimensions[1] });
  return page;
}

export async function pdfOutput(pdf, name) {
  return output(await pdf.save(), name + '.pdf', 'application/pdf');
}

function area(value) {
  const parts = value?.split(',').map(part => Number(part.trim()));
  if (!parts || parts.length !== 4 || parts.some(part => !Number.isFinite(part) || part < 0) ||
    !parts[2] || !parts[3] || parts[0] + parts[2] > 100.01 || parts[1] + parts[3] > 100.01) {
    throw new Error('Draw an area or enter four percentages within the page.');
  }
  return parts.map(part => part / 100);
}

function pdfArea(page, box) {
  let [left, top, width, height] = box;
  const angle = ((page.getRotation().angle % 360) + 360) % 360;
  if (angle === 90) [left, top, width, height] = [top, 1 - left - width, height, width];
  if (angle === 180) [left, top] = [1 - left - width, 1 - top - height];
  if (angle === 270) [left, top, width, height] = [1 - top - height, left, height, width];
  const crop = page.getCropBox();
  return {
    x: crop.x + left * crop.width,
    y: crop.y + (1 - top - height) * crop.height,
    width: width * crop.width,
    height: height * crop.height,
  };
}

export async function extractText(document) {
  const pages = [];
  for (let i = 1; i <= document.numPages; i++) {
    const page = await document.getPage(i);
    const { items } = await page.getTextContent();
    let previousY;
    let line = '';
    const lines = [];
    for (const item of items) {
      if (!('str' in item)) continue;
      const y = item.transform[5];
      if (line && previousY !== undefined && Math.abs(y - previousY) > 3) { lines.push(line.trim()); line = ''; }
      line += (line ? ' ' : '') + item.str;
      previousY = y;
      if (item.hasEOL) { lines.push(line.trim()); line = ''; }
    }
    if (line) lines.push(line.trim());
    pages.push(lines.join('\n'));
  }
  return pages;
}

function placeText(page, text, font, area, size, options = {}) {
  page.drawText(text, { x: area.x, y: area.y + Math.max(0, area.height - size), font, size, maxWidth: area.width, color: ink, ...options });
}

function removeWatermarks(page) {
  const stamp = page.node.lookupMaybe(watermarkKey, PDFArray);
  const streams = page.node.Contents();
  const annotations = page.node.Annots();
  if (stamp && streams instanceof PDFArray) {
    for (let i = streams.size() - 1; i >= 0; i--) {
      for (let j = 0; j < stamp.size(); j++) if (streams.get(i) === stamp.get(j)) { streams.remove(i); break; }
    }
    page.node.delete(watermarkKey);
  }
  if (annotations) for (let i = annotations.size() - 1; i >= 0; i--) {
    const annotation = annotations.lookup(i);
    if (annotation?.get?.(PDFName.of('Subtype')) === PDFName.of('Watermark')) annotations.remove(i);
  }
}

function watermark(pdf, page, text, font) {
  // Keep the watermark in its own content stream so it can be removed later.
  const size = Math.min(52, page.getWidth() * .73 / Math.max(1, font.widthOfTextAtSize(text, 1)));
  const original = page.getContentStream;
  const stream = pdf.context.contentStream([]);
  const ref = pdf.context.register(stream);
  page.node.addContentStream(ref);
  page.getContentStream = () => stream;
  try {
    page.drawText(text, { font, size, x: page.getWidth() * .15, y: page.getHeight() * .43, rotate: degrees(24), opacity: .23, color: ink });
  } finally {
    page.getContentStream = original;
  }
  const recorded = page.node.lookupMaybe(watermarkKey, PDFArray) || pdf.context.obj([]);
  recorded.push(ref);
  page.node.set(watermarkKey, recorded);
}

async function editable(id, files, options) {
  const name = basename(files[0].name);
  if (id === 'merge') {
    if (files.length < 2) throw new Error('Choose at least two PDFs.');
    const combined = await PDFDocument.create();
    for (const file of files) {
      const input = await PDFDocument.load(await bytes(file));
      for (const page of await combined.copyPages(input, input.getPageIndices())) combined.addPage(page);
    }
    return pdfOutput(combined, 'merged');
  }
  const pdf = await PDFDocument.load(await bytes(files[0]), { updateMetadata: false });
  const count = pdf.getPageCount();
  const indexes = pageIndexes(options.pages, count, ['edit', 'sign'].includes(id));
  if (id === 'split') {
    const entries = [];
    for (const index of new Set(indexes)) {
      const single = await PDFDocument.create();
      single.addPage((await single.copyPages(pdf, [index]))[0]);
      entries.push(await pdfOutput(single, name + '-' + (index + 1)));
    }
    return entries.length === 1 ? entries[0] : zipped(entries, name + '-pages.zip');
  }
  if (id === 'organize') {
    if (!options.pages.trim()) throw new Error('Enter a new page order.');
    const organized = await PDFDocument.create();
    for (const index of indexes) organized.addPage((await organized.copyPages(pdf, [index]))[0]);
    return pdfOutput(organized, name + '-organized');
  }
  if (id === 'metadata') {
    const metadata = {
      Pages: count, Title: pdf.getTitle(), Author: pdf.getAuthor(), Subject: pdf.getSubject(),
      Keywords: pdf.getKeywords(), Creator: pdf.getCreator(), Producer: pdf.getProducer(),
      Created: pdf.getCreationDate()?.toISOString(), Modified: pdf.getModificationDate()?.toISOString(),
    };
    const text = Object.entries(metadata).filter(([, value]) => value).map(([key, value]) => key + ': ' + value).join('\n');
    return { text, ...output(text, name + '-metadata.txt', 'text/plain') };
  }
  if (id === 'form') {
    const form = pdf.getForm();
    const supported = [PDFTextField, PDFCheckBox, PDFDropdown, PDFRadioGroup, PDFOptionList];
    const fields = form.getFields().filter(field => supported.some(Type => field instanceof Type));
    if (!fields.length) throw new Error('No supported fillable fields were found.');
    if (!Object.hasOwn(options, 'field-0')) {
      return { fields: fields.map((field, index) => {
        const values = field.getOptions?.();
        const checked = field instanceof PDFCheckBox;
        const chosen = [field.getSelected?.()].flat()[0];
        return {
          id: 'field-' + index,
          label: field.getName(),
          value: checked ? (field.isChecked() ? 'Yes' : 'No') : field.getText?.() ?? chosen ?? '',
          values: checked ? ['No', 'Yes'] : values && ['', ...values],
        };
      }) };
    }
    fields.forEach((field, index) => {
      const value = options['field-' + index];
      if (field.setText) field.setText(value);
      else if (field.check) field[value === 'Yes' ? 'check' : 'uncheck']();
      else if (value) field.select(value);
      else field.clear?.();
    });
    return pdfOutput(pdf, name + '-filled');
  }
  const font = ['number', 'watermark', 'edit', 'sign'].includes(id)
    ? await pdf.embedFont(id === 'sign' ? StandardFonts.TimesRomanItalic : StandardFonts.Helvetica) : undefined;
  if (['watermark', 'edit', 'sign'].includes(id) && !options.text.trim()) throw new Error('Enter text first.');
  const box = ['edit', 'sign', 'crop'].includes(id) ? area(options.box) : null;
  for (const index of new Set(indexes)) {
    const page = pdf.getPage(index);
    const section = box && pdfArea(page, box);
    if (id === 'rotate') page.setRotation(degrees((page.getRotation().angle + Number(options.angle)) % 360));
    if (id === 'crop') page.setCropBox(section.x, section.y, section.width, section.height);
    if (id === 'number') page.drawText(String(index + 1), { x: page.getWidth() / 2 - 3, y: 14, size: 10, font, color: ink });
    if (id === 'watermark') watermark(pdf, page, options.text.trim().replace(/\s+/g, ' '), font);
    if (id === 'unwatermark') removeWatermarks(page);
    if (id === 'edit' || id === 'sign') placeText(page, options.text.trim(), font, section, id === 'sign' ? 19 : 13);
  }
  return pdfOutput(pdf, name + '-' + id);
}

async function extractImages(document, name) {
  const entries = [];
  for (let index = 0; index < document.numPages; index++) {
    const page = await document.getPage(index + 1);
    const { fnArray, argsArray } = await page.getOperatorList();
    const used = new Set();
    for (const [i, operation] of fnArray.entries()) {
      const [argument] = argsArray[i] || [];
      const external = operation === renderer.OPS.paintImageXObject || operation === renderer.OPS.paintImageXObjectRepeat;
      if (!external && operation !== renderer.OPS.paintInlineImageXObject) continue;
      if (external && used.has(argument)) continue;
      if (external) used.add(argument);
      const image = external ? (argument.startsWith('g_') ? page.commonObjs : page.objs).get(argument) : argument;
      if (!image?.width || !image.height || image.width * image.height > 40_000_000) continue;
      const canvas = globalThis.document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      if (image.bitmap) ctx.drawImage(image.bitmap, 0, 0);
      else if (image.data) {
        const pixels = ctx.createImageData(image.width, image.height);
        const stride = Math.ceil(image.width / 8);
        for (let pixel = 0; pixel < image.width * image.height; pixel++) {
          const offset = pixel * 4;
          if (image.kind === renderer.ImageKind.GRAYSCALE_1BPP) {
            const x = pixel % image.width;
            const bit = image.data[Math.floor(pixel / image.width) * stride + (x >> 3)] & (128 >> (x % 8));
            pixels.data.fill(bit ? 255 : 0, offset, offset + 3);
          } else {
            const step = image.kind === renderer.ImageKind.RGBA_32BPP ? 4 : 3;
            pixels.data.set(image.data.subarray(pixel * step, pixel * step + step), offset);
          }
          if (image.kind !== renderer.ImageKind.RGBA_32BPP) pixels.data[offset + 3] = 255;
        }
        ctx.putImageData(pixels, 0, 0);
      } else continue;
      entries.push(output(await canvasBlob(canvas), name + '-p' + (index + 1) + '-' + i + '.png'));
    }
  }
  return zipped(entries, name + '-images.zip');
}

async function compare(files) {
  if (files.length !== 2) throw new Error('Choose exactly two PDFs.');
  const left = await openRendered(files[0]);
  let right;
  try {
    right = await openRendered(files[1]);
    const report = await PDFDocument.create();
    if (Math.max(left.numPages, right.numPages) > 100) throw new Error('Compare PDFs of up to 100 pages.');
    for (let index = 0; index < Math.max(left.numPages, right.numPages); index++) {
      const a = index < left.numPages ? (await renderPage(left, index, .8)).canvas : null;
      const b = index < right.numPages ? (await renderPage(right, index, .8)).canvas : null;
      const width = Math.max(a?.width || 0, b?.width || 0);
      const height = Math.max(a?.height || 0, b?.height || 0);
      const canvas = globalThis.document.createElement('canvas');
      canvas.width = width * 2 + 12;
      canvas.height = height + 30;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      if (a) ctx.drawImage(a, 0, 30);
      if (b) ctx.drawImage(b, width + 12, 30);
      const first = ctx.getImageData(0, 30, width, height);
      const second = ctx.getImageData(width + 12, 30, width, height);
      let changed = a?.width !== b?.width || a?.height !== b?.height;
      for (let i = 0; i < first.data.length; i += 4) {
        if (Math.max(Math.abs(first.data[i] - second.data[i]), Math.abs(first.data[i + 1] - second.data[i + 1]), Math.abs(first.data[i + 2] - second.data[i + 2])) > 36) {
          changed = true;
          second.data[i] = 255; second.data[i + 1] *= .63; second.data[i + 2] *= .63;
        }
      }
      if (!changed) continue;
      ctx.putImageData(second, width + 12, 30);
      ctx.fillStyle = '#222';
      ctx.font = '16px sans-serif';
      ctx.fillText('Original · ' + (index + 1), 6, 20);
      ctx.fillText('Comparison · ' + (index + 1), width + 18, 20);
      await addCanvas(report, canvas);
    }
    return report.getPageCount() ? pdfOutput(report, 'comparison') : { text: 'No visual differences found.' };
  } finally {
    await closeRendered(left);
    await closeRendered(right);
  }
}

const rasterIds = new Set(['compress', 'redact', 'repair', 'flatten', 'pdf-image', 'extract-images', 'extract-text', 'ocr']);

export async function pdfTool(id, files, options, progress) {
  if (id === 'compare') return compare(files);
  if (id === 'image-pdf' || id === 'scan') {
    const pdf = await PDFDocument.create();
    for (const file of files) await addCanvas(pdf, await imageCanvas(file));
    return pdfOutput(pdf, files.length === 1 ? basename(files[0].name) : 'images');
  }
  if (!rasterIds.has(id)) return editable(id, files, options);
  const name = basename(files[0].name);
  const inputIsPdf = /\.pdf$/i.test(files[0].name) || files[0].type === 'application/pdf';
  const input = id !== 'ocr' || inputIsPdf ? await openRendered(files[0]) : null;
  let worker;
  try {
    if (id === 'extract-text') {
      const text = (await extractText(input)).join('\n\f\n');
      if (!text.replace(/\f/g, '').trim()) return { text: 'No selectable text found. Try Searchable PDF.' };
      return output(text, name + '.txt', 'text/plain;charset=utf-8');
    }
    if (id === 'extract-images') return await extractImages(input, name);
    const count = input?.numPages || 1;
    const indexes = pageIndexes(options.pages, count);
    const targets = new Set(indexes);
    if ((id === 'pdf-image' ? indexes.length : count) > 100) throw new Error('Process up to 100 pages at a time. Split the PDF first.');
    const pdf = await PDFDocument.create();
    const box = id === 'redact' ? area(options.box) : null;
    const entries = [];
    const quality = { High: [1.45, .82], Medium: [1.1, .62], Small: [.8, .45] }[options.quality];
    const font = id === 'ocr' ? await pdf.embedFont(StandardFonts.Helvetica) : undefined;
    if (id === 'ocr') {
      const lang = { English: 'eng', Spanish: 'spa', French: 'fra', German: 'deu' }[options.language];
      progress('Loading text recognition…');
      worker = await createWorker(lang, 1, {
        workerPath: asset('tesseract-worker.min.js'),
        corePath: asset('tesseract-core-lstm.wasm.js'),
        langPath: 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/' + lang + '@1.0.0/4.0.0_best_int',
      });
    }
    const selected = id === 'pdf-image' ? [...targets] : Array.from({ length: count }, (_, index) => index);
    for (const index of selected) {
      progress('Processing page ' + (index + 1) + ' of ' + count + '…');
      const { canvas, size } = input
        ? await renderPage(input, index, quality?.[0] || (id === 'ocr' ? 2 : 1.5))
        : { canvas: await imageCanvas(files[0]) };
      if (id === 'pdf-image') {
        const jpg = options.format === 'JPG';
        entries.push(output(await canvasBlob(canvas, jpg ? 'image/jpeg' : 'image/png'), name + '-' + (index + 1) + (jpg ? '.jpg' : '.png')));
        continue;
      }
      if (box && targets.has(index)) {
        const [x, y, width, height] = box.map((value, i) => value * (i % 2 ? canvas.height : canvas.width));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#000';
        ctx.fillRect(Math.floor(x), Math.floor(y), Math.ceil(x + width) - Math.floor(x), Math.ceil(y + height) - Math.floor(y));
      }
      const page = await addCanvas(pdf, canvas, size, quality?.[1]);
      if (worker) {
        const { data } = await worker.recognize(canvas, {}, { blocks: true });
        const lines = (data.blocks || []).flatMap(block => block.paragraphs.flatMap(paragraph => paragraph.lines));
        for (const line of lines) {
          const { x0, y0, y1 } = line.bbox;
          const text = Array.from(line.text.trim()).filter(char => {
            try { font.encodeText(char); return true; } catch { return false; }
          }).join('');
          if (text) page.drawText(text, {
            x: x0 * page.getWidth() / canvas.width,
            y: page.getHeight() * (1 - y1 / canvas.height),
            size: Math.max(1, (y1 - y0) * page.getHeight() / canvas.height * .8),
            font, opacity: 0,
          });
        }
      }
    }
    if (entries.length) return entries.length === 1 ? entries[0] : zipped(entries, name + '-pages.zip');
    const converted = await pdfOutput(pdf, name + '-' + id);
    if (id === 'compress' && converted.blob.size >= files[0].size) {
      return { text: 'This PDF is already smaller than the compressed version. Try a lower quality or keep the original.' };
    }
    return converted;
  } finally {
    await worker?.terminate();
    await closeRendered(input);
  }
}
