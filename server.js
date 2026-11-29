import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';

const mime = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  jpg: 'image/jpeg',
  png: 'image/png',
  svg: 'image/svg+xml',
  wasm: 'application/wasm',
};

const limit = 25 * 1024 * 1024;
let active = 0;

async function decode(request, response) {
  // Explicit raster coders prevent filenames, URLs, and document delegates being supplied by clients.
  const coder = new URL(request.url, 'http://localhost').searchParams.get('format')?.toLowerCase();
  if (!['heic', 'heif', 'avif', 'tiff', 'ico', 'bmp', 'tga', 'psd', 'gif', 'webp', 'jp2', 'jxl', 'qoi', 'pnm', 'dds', 'exr', 'jng', 'miff', 'pcx', 'sgi', 'xbm', 'xpm'].includes(coder)) {
    response.writeHead(415).end('This image format could not be decoded.');
    return;
  }
  if (Number(request.headers['content-length']) > limit) {
    response.writeHead(413).end('The file exceeds 25 MB.');
    return;
  }
  if (active >= 2) {
    response.writeHead(503).end('The decoder is busy. Try again in a moment.');
    return;
  }

  active++;
  const child = spawn(process.env.MAGICK_BIN || 'magick', [
    '-limit', 'memory', '128MiB', '-limit', 'map', '256MiB', '-limit', 'disk', '0',
    '-limit', 'width', '8192', '-limit', 'height', '8192', '-limit', 'thread', '2',
    '-limit', 'time', '12', coder + ':-[0]', '-auto-orient', 'png:-',
  ], { stdio: ['pipe', 'pipe', 'ignore'] });
  let sent = false;
  const fail = (status, message) => {
    if (sent) return;
    sent = true;
    child.kill('SIGKILL');
    if (!response.destroyed) response.writeHead(status).end(message);
  };
  const timeout = setTimeout(() => fail(504, 'Decoding took too long.'), 15000);
  const chunks = [];
  let outputSize = 0;
  let inputSize = 0;
  child.stdin.on('error', () => {});
  child.stdout.on('data', chunk => {
    outputSize += chunk.length;
    if (outputSize > 64 * 1024 * 1024) fail(413, 'The decoded image is too large.');
    if (!sent) chunks.push(chunk);
  });
  child.on('error', () => fail(503, 'The extended image decoder is unavailable.'));
  child.on('close', code => {
    clearTimeout(timeout);
    active--;
    if (sent) return;
    if (code !== 0 || !chunks.length) {
      fail(422, 'The decoder could not read this image.');
      return;
    }
    sent = true;
    response.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' }).end(Buffer.concat(chunks));
  });
  response.on('close', () => {
    if (!sent) fail(499, '');
  });
  request.on('data', chunk => {
    inputSize += chunk.length;
    if (inputSize > limit) fail(413, 'The file exceeds 25 MB.');
  });
  request.pipe(child.stdin);
}

createServer(async (request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname;
  response.setHeader('X-Content-Type-Options', 'nosniff');
  if (request.method === 'POST' && pathname === '/decode') {
    await decode(request, response);
    return;
  }
  const file = pathname === '/' ? '/index.html' : pathname;
  const isPublic = /^\/public\/(?:[\w@.-]+\/)*[\w@.-]+$/.test(file);
  if (!['GET', 'HEAD'].includes(request.method) || (!isPublic && !['/index.html', '/tools.html'].includes(file))) {
    response.writeHead(404).end();
    return;
  }
  try {
    const data = await readFile(new URL('.' + file, import.meta.url));
    const extension = file.split('.').at(-1);
    response.writeHead(200, {
      'Content-Type': mime[extension] || 'application/octet-stream',
      'Content-Length': data.length,
    }).end(request.method === 'HEAD' ? undefined : data);
  } catch {
    response.writeHead(404).end();
  }
}).listen(Number(process.env.PORT || 3000), process.env.HOST || '0.0.0.0', () => {
  console.log('anything2png listening on port ' + (process.env.PORT || 3000));
});
