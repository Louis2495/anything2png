import { heicTo, isHeic } from 'heic-to/csp';
import UTIF from 'utif';
import { basename, canvasBlob, output, zipped } from './common.js';

export async function imageCanvas(file) {
  let source = file;
  const extension = file.name?.split('.').at(-1).toLowerCase();
  if (['heic', 'heif'].includes(extension) || /heic|heif/.test(file.type) || await isHeic(file)) {
    source = await heicTo({ blob: file, type: 'image/png' });
  }
  const canvas = document.createElement('canvas');
  if (['tiff', 'tif'].includes(extension) || file.type === 'image/tiff') {
    const buffer = await file.arrayBuffer();
    const [frame] = UTIF.decode(buffer);
    checkSize(frame?.t256?.[0], frame?.t257?.[0]);
    UTIF.decodeImage(buffer, frame);
    canvas.width = frame.width;
    canvas.height = frame.height;
    canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(UTIF.toRGBA8(frame)), frame.width, frame.height), 0, 0);
    return canvas;
  }
  const url = URL.createObjectURL(source);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    checkSize(image.naturalWidth, image.naturalHeight);
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    canvas.getContext('2d').drawImage(image, 0, 0);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function checkSize(width, height) {
  if (!width || !height || width > 8192 || height > 8192 || width * height > 40_000_000) {
    throw new Error('Choose an image within 8,192 pixels per side and 40 megapixels.');
  }
}

export async function decodeImage(file) {
  return canvasBlob(await imageCanvas(file));
}

async function iconBlob(original) {
  const canvas = document.createElement('canvas');
  const scale = Math.min(256 / original.width, 256 / original.height, 1);
  canvas.width = Math.max(1, Math.round(original.width * scale));
  canvas.height = Math.max(1, Math.round(original.height * scale));
  canvas.getContext('2d').drawImage(original, 0, 0, canvas.width, canvas.height);
  const png = await canvasBlob(canvas);
  const header = new ArrayBuffer(22);
  const view = new DataView(header);
  view.setUint16(2, 1, true);
  view.setUint16(4, 1, true);
  view.setUint8(6, canvas.width % 256);
  view.setUint8(7, canvas.height % 256);
  view.setUint16(10, 1, true);
  view.setUint16(12, 32, true);
  view.setUint32(14, png.size, true);
  view.setUint32(18, 22, true);
  return new Blob([header, png], { type: 'image/x-icon' });
}

function bmpBlob(canvas) {
  const { width, height } = canvas;
  const stride = (width * 3 + 3) & ~3;
  const buffer = new ArrayBuffer(54 + stride * height);
  const view = new DataView(buffer);
  view.setUint16(0, 0x4d42, true);
  view.setUint32(2, buffer.byteLength, true);
  view.setUint32(10, 54, true);
  view.setUint32(14, 40, true);
  view.setUint32(18, width, true);
  view.setInt32(22, -height, true);
  view.setUint16(26, 1, true);
  view.setUint16(28, 24, true);
  const rgba = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  const data = new Uint8Array(buffer, 54);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const from = (y * width + x) * 4;
    const to = y * stride + x * 3;
    const alpha = rgba[from + 3] / 255;
    for (let channel = 0; channel < 3; channel++) {
      data[to + channel] = rgba[from + 2 - channel] * alpha + 255 * (1 - alpha);
    }
  }
  return new Blob([buffer], { type: 'image/bmp' });
}

export async function convertImages(files, format) {
  const extension = format.toLowerCase();
  const entries = [];
  for (const file of files) {
    const canvas = await imageCanvas(file);
    let blob;
    if (extension === 'ico') blob = await iconBlob(canvas);
    else if (extension === 'bmp') blob = bmpBlob(canvas);
    else if (extension === 'jpg') {
      const context = canvas.getContext('2d');
      context.globalCompositeOperation = 'destination-over';
      context.fillStyle = 'white';
      context.fillRect(0, 0, canvas.width, canvas.height);
      blob = await canvasBlob(canvas, 'image/jpeg');
    } else blob = await canvasBlob(canvas, 'image/' + extension);
    entries.push(output(blob, basename(file.name) + '.' + extension));
  }
  return entries.length === 1 ? entries[0] : zipped(entries, 'images.zip');
}
