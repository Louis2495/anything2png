import { proxy, wrap } from 'comlink';
import { fileTypeFromBlob } from 'file-type';
import { bytes, basename, output, zipped } from './common.js';

const limits = { count: 1000, size: 200 * 1024 * 1024 };

function safePath(path) {
  const parts = path.replaceAll('\\', '/').split('/').filter(part => part !== '.');
  if (!parts.length || parts.some(part => !part || part === '..' || /[:\u0000-\u001f]/.test(part))) {
    throw new Error('The archive contains an unsafe file path.');
  }
  return parts.join('/');
}

async function unpack(file) {
  const worker = new Worker(new URL('./archive-worker.js', import.meta.url), { type: 'module' });
  let timeout;
  try {
    const operation = async () => {
      const Remote = wrap(worker);
      let ready;
      const waiting = new Promise(resolve => { ready = resolve; });
      const archive = await new Remote(proxy(ready));
      await waiting;
      await new Promise(resolve => archive.open(file, proxy(resolve)));
      const entries = (await archive.listFiles()).filter(entry => entry.type === 'FILE');
      if (entries.length > limits.count || entries.reduce((total, entry) => total + entry.size, 0) > limits.size || entries.some(entry => entry.size < 0)) {
        throw new Error('Archives must contain at most 1,000 files and expand to under 200 MB.');
      }
      const items = entries.map(entry => safePath(entry.path));
      const result = [];
      const used = new Set();
      for (const [index, entry] of entries.entries()) {
        if (used.has(items[index])) throw new Error('The archive contains duplicate file paths.');
        used.add(items[index]);
        const extracted = await archive.extractSingleFile(entry.path);
        if (!extracted?.fileData) throw new Error('Could not read an archived file. The archive may be encrypted or damaged.');
        result.push(output(extracted.fileData, items[index]));
      }
      if (!result.length) throw new Error('No files found in this archive.');
      return result;
    };
    return await Promise.race([operation(), new Promise((_, reject) => {
      timeout = setTimeout(() => reject(new Error('Could not open this archive. Check its format and size.')), 60_000);
      worker.onerror = () => reject(new Error('The archive engine did not load.'));
    })]);
  } finally {
    clearTimeout(timeout);
    worker.terminate();
  }
}

async function tar(entries, name) {
  const parts = [];
  const encoder = new TextEncoder();
  const used = new Set();
  for (const entry of entries) {
    const path = encoder.encode(safePath(entry.name));
    if (path.length > 100) throw new Error('TAR supports file paths up to 100 bytes in this tool. Choose ZIP for longer paths.');
    if (used.has(entry.name)) throw new Error('Rename duplicate files before creating a TAR.');
    used.add(entry.name);
    const header = new Uint8Array(512);
    const write = (value, offset) => header.set(encoder.encode(value), offset);
    const octal = (value, length) => value.toString(8).padStart(length - 1, '0') + '\0';
    header.set(path);
    write('0000644\0', 100);
    write('0000000\0', 108);
    write('0000000\0', 116);
    write(octal(entry.blob.size, 12), 124);
    write(octal(0, 12), 136);
    write('        ', 148);
    write('0', 156);
    write('ustar\x0000', 257);
    const checksum = header.reduce((sum, value) => sum + value, 0);
    write(checksum.toString(8).padStart(6, '0') + '\0 ', 148);
    parts.push(header, entry.blob, new Uint8Array((512 - entry.blob.size % 512) % 512));
  }
  return output(new Blob([...parts, new Uint8Array(1024)], { type: 'application/x-tar' }), name + '.tar');
}

async function detect(file) {
  let type;
  try { type = await fileTypeFromBlob(file); } catch { /* A truncated file may have no recognizable header. */ }
  if (!type) {
    const sample = await bytes(file.slice(0, 8192));
    if (sample.length && !sample.some(value => value === 0)) {
      const text = new TextDecoder().decode(sample).trimStart();
      if (/^<\?xml\b/.test(text)) type = { mime: 'application/xml', ext: 'xml' };
      else if (/^(?:<!doctype html|<html)\b/i.test(text)) type = { mime: 'text/html', ext: 'html' };
      else if (/^(?:<svg|<\?xml[^>]*>\s*<svg)\b/i.test(text)) type = { mime: 'image/svg+xml', ext: 'svg' };
      else if (text && !/[\u0000-\u0008\u000e-\u001f\ufffd]/.test(text)) type = { mime: 'text/plain', ext: 'txt' };
    }
  }
  return { text: [file.name, type ? type.ext.toUpperCase() + ' · ' + type.mime : 'Unknown format', new Intl.NumberFormat().format(file.size) + ' bytes'].join('\n') };
}

export async function archiveTool(id, files, options) {
  if (id === 'detect') return detect(files[0]);
  const name = id === 'archive-create' ? 'files' : basename(files[0].name);
  const entries = id === 'archive-create'
    ? files.map(file => output(file, safePath(file.name)))
    : await unpack(files[0]);
  if (id === 'archive-extract') return { entries, ...await zipped(entries, name + '-extracted.zip') };
  return options.format === 'TAR' ? tar(entries, name) : zipped(entries, name + '.zip');
}
