import { zipSync } from 'fflate';

export const basename = name => name.split(/[\\/]/).at(-1).replace(/\.[^.]+$/, '') || 'output';
export const bytes = async file => new Uint8Array(await file.arrayBuffer());

export function output(data, name, type = 'application/octet-stream') {
  return { blob: data instanceof Blob ? data : new Blob([data], { type }), name };
}

export async function zipped(entries, name) {
  const contents = Object.create(null);
  for (const entry of entries) {
    const path = entry.name;
    const separator = path.lastIndexOf('/');
    const dot = path.lastIndexOf('.');
    const extension = dot > separator ? path.slice(dot) : '';
    const stem = extension ? path.slice(0, dot) : path;
    let key = path;
    for (let suffix = 2; Object.hasOwn(contents, key); suffix++) key = stem + '-' + suffix + extension;
    contents[key] = await bytes(entry.blob);
  }
  if (!entries.length) throw new Error('No matching files were found.');
  return output(zipSync(contents, { level: 4 }), name, 'application/zip');
}

export function canvasBlob(canvas, type = 'image/png', quality = .9) {
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob?.type === type) resolve(blob);
    else reject(new Error('This browser cannot encode the selected format.'));
  }, type, quality));
}
