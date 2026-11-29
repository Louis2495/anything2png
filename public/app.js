import { edgeMap, snapLiveStroke, snapOutline } from './edges.js?v=live-snap';

const byId = id => document.getElementById(id);
const canvas = byId('canvas');
const ctx = canvas.getContext('2d');
const stage = byId('stage');
const frame = byId('frame');
const status = message => { byId('status').textContent = message; };
const source = document.createElement('canvas');
const result = document.createElement('canvas');
let image;
let edges;
let filename = 'sample.jpg';
let mode = 'keep';
let preview = false;
let regions = [];
const undoStack = [];
const redoStack = [];
let stroke;
let loading = 0;
let dragDepth = 0;

function fit() {
  if (!image) return;
  const style = getComputedStyle(stage);
  const availableWidth = stage.clientWidth - 2 * parseFloat(style.paddingLeft);
  const availableHeight = stage.clientHeight - 2 * parseFloat(style.paddingTop);
  const scale = Math.min(availableWidth / canvas.width, availableHeight / canvas.height);
  frame.style.width = Math.max(1, canvas.width * scale) + 'px';
  frame.style.height = Math.max(1, canvas.height * scale) + 'px';
}
new ResizeObserver(fit).observe(stage);

function traceStroke(context, points, width, height) {
  context.beginPath();
  context.moveTo(points[0].x * width, points[0].y * height);
  for (const point of points.slice(1)) context.lineTo(point.x * width, point.y * height);
}

function composite(target, original) {
  const { width, height } = target;
  const context = target.getContext('2d');
  const mask = document.createElement('canvas');
  mask.width = width;
  mask.height = height;
  const maskContext = mask.getContext('2d');
  if (regions[0]?.mode !== 'keep') maskContext.fillRect(0, 0, width, height);
  for (const region of regions) {
    maskContext.globalCompositeOperation = region.mode === 'keep' ? 'source-over' : 'destination-out';
    traceStroke(maskContext, region.points, width, height);
    maskContext.closePath();
    maskContext.fill('evenodd');
  }
  context.clearRect(0, 0, width, height);
  context.drawImage(original, 0, 0, width, height);
  context.globalCompositeOperation = 'destination-in';
  context.drawImage(mask, 0, 0);
  context.globalCompositeOperation = 'source-over';
}

function render() {
  if (!image) return;
  const { width, height } = canvas;
  ctx.clearRect(0, 0, width, height);
  if (!preview && regions.length) {
    ctx.globalAlpha = .22;
    ctx.drawImage(source, 0, 0);
    ctx.globalAlpha = 1;
  }
  ctx.drawImage(result, 0, 0);
  if (preview) return;
  const scale = width / (canvas.getBoundingClientRect().width || width);
  for (const region of regions) {
    traceStroke(ctx, region.points, width, height);
    ctx.closePath();
    paintOutline(region.mode, scale);
  }
  if (stroke) {
    traceStroke(ctx, stroke.snapped || stroke.points, 1, 1);
    paintOutline(stroke.mode, scale);
  }
}

function paintOutline(mode, scale) {
  ctx.strokeStyle = '#1e261f';
  ctx.lineWidth = 3.5 * scale;
  ctx.stroke();
  ctx.setLineDash([5 * scale, 4 * scale]);
  ctx.strokeStyle = mode === 'keep' ? '#d5f58b' : '#ff9d92';
  ctx.lineWidth = 2 * scale;
  ctx.stroke();
  ctx.setLineDash([]);
}

function update() {
  composite(result, source);
  render();
  byId('undo').disabled = !undoStack.length;
  byId('redo').disabled = !redoStack.length;
  byId('reset').disabled = !regions.length;
  const count = regions.length;
  status(count ? count + (count === 1 ? ' region selected' : ' regions selected') : 'Draw to select a region');
}

function setView(isPreview) {
  preview = isPreview;
  stage.classList.toggle('preview', preview);
  byId('edit').setAttribute('aria-pressed', String(!preview));
  byId('preview').setAttribute('aria-pressed', String(preview));
  render();
}

function loadImage(url) {
  const element = new Image();
  element.src = url;
  return element.decode().then(() => element);
}

async function openFile(file) {
  if (!file) return;
  const operation = ++loading;
  status('Opening image…');
  try {
    if (file.size > 25 * 1024 * 1024) throw new Error('Choose an image under 25 MB.');
    let url = URL.createObjectURL(file);
    let decoded;
    try {
      decoded = await loadImage(url);
    } catch {
      const extension = file.name.split('.').pop().toLowerCase();
      const aliases = { tif: 'tiff', j2k: 'jp2', jpf: 'jp2', pbm: 'pnm', pgm: 'pnm', ppm: 'pnm', pam: 'pnm' };
      if (['heic', 'heif', 'tif', 'tiff'].includes(extension)) {
        const { decodeImage } = await import('./vendor/images.js');
        const blob = await decodeImage(file);
        URL.revokeObjectURL(url);
        url = URL.createObjectURL(blob);
        decoded = await loadImage(url);
      } else {
        const response = await fetch(new URL('../decode', import.meta.url).pathname + '?format=' + encodeURIComponent(aliases[extension] || extension), {
          method: 'POST', body: file,
        });
        if (!response.ok) throw new Error('This image format could not be opened.');
        URL.revokeObjectURL(url);
        url = URL.createObjectURL(await response.blob());
        decoded = await loadImage(url);
      }
    } finally {
      URL.revokeObjectURL(url);
    }
    if (operation === loading) setImage(decoded, file.name);
  } catch (error) {
    if (operation === loading) status(error.message || 'This image could not be opened.');
  }
}

function setImage(decoded, name, label = name) {
  const { naturalWidth: width, naturalHeight: height } = decoded;
  if (!width || !height || width > 8192 || height > 8192 || width * height > 40_000_000) {
    throw new Error('Choose an image within 8,192 pixels per side and 40 megapixels.');
  }
  image = decoded;
  filename = name;
  regions = [];
  undoStack.length = 0;
  redoStack.length = 0;
  stroke = undefined;
  const scale = Math.min(1, 1100 / Math.max(width, height));
  canvas.width = source.width = result.width = Math.max(1, Math.round(width * scale));
  canvas.height = source.height = result.height = Math.max(1, Math.round(height * scale));
  const sourceContext = source.getContext('2d', { willReadFrequently: true });
  sourceContext.drawImage(image, 0, 0, source.width, source.height);
  edges = edgeMap(sourceContext.getImageData(0, 0, source.width, source.height).data, source.width, source.height);
  byId('name').textContent = label;
  byId('dimensions').textContent = width + ' × ' + height + ' px';
  byId('placeholder').hidden = true;
  byId('download-button').disabled = false;
  frame.hidden = false;
  fit();
  setView(false);
  update();
}

function eventPoint(event, rect) {
  return {
    x: Math.max(0, Math.min(canvas.width, (event.clientX - rect.left) * canvas.width / rect.width)),
    y: Math.max(0, Math.min(canvas.height, (event.clientY - rect.top) * canvas.height / rect.height)),
  };
}

function addPoint(point) {
  const previous = stroke.points.at(-1);
  if (previous?.x === point.x && previous.y === point.y) return;
  stroke.points.push(point);
  if (stroke.snapped) {
    snapLiveStroke(stroke.points, stroke.snapped, edges, canvas.width, canvas.height, stroke.radius);
  }
}

function extendStroke(event) {
  const rect = canvas.getBoundingClientRect();
  const point = eventPoint(event, rect);
  const last = stroke.last;
  const distance = Math.hypot(point.x - last.x, point.y - last.y);
  const steps = Math.ceil(distance / Math.max(1, canvas.width / rect.width * 3));
  for (let i = 1; i <= steps; i++) {
    addPoint({ x: last.x + (point.x - last.x) * i / steps, y: last.y + (point.y - last.y) * i / steps });
  }
  stroke.last = point;
}

canvas.addEventListener('pointerdown', event => {
  if (!image || preview || stroke || event.button !== 0 || !event.isPrimary) return;
  const rect = canvas.getBoundingClientRect();
  const point = eventPoint(event, rect);
  const radius = byId('snap').checked ? Math.max(4, Math.min(56, Math.round(24 * canvas.width / rect.width))) : 0;
  stroke = { mode, points: [], snapped: radius ? [] : null, last: point, radius, pointer: event.pointerId };
  canvas.setPointerCapture(event.pointerId);
  addPoint(point);
  render();
});
canvas.addEventListener('pointermove', event => {
  if (stroke?.pointer !== event.pointerId) return;
  extendStroke(event);
  render();
});
canvas.addEventListener('pointerup', event => {
  if (stroke?.pointer !== event.pointerId) return;
  extendStroke(event);
  const outline = stroke;
  stroke = undefined;
  if (outline.points.length < 3) {
    render();
    status('Draw around an area before releasing.');
    return;
  }
  const { width, height } = canvas;
  const completed = outline.radius
    ? snapOutline(outline.points, edges, width, height, outline.radius)
    : outline.points;
  const points = completed.map(({ x, y }) => ({ x: x / width, y: y / height }));
  commitRegions([...regions, { mode: outline.mode, points }]);
});
for (const type of ['pointercancel', 'lostpointercapture']) {
  canvas.addEventListener(type, event => {
    if (stroke?.pointer !== event.pointerId) return;
    stroke = undefined;
    render();
  });
}

byId('open').addEventListener('click', () => byId('file').click());
byId('file').addEventListener('change', event => {
  openFile(event.target.files[0]);
  event.target.value = '';
});
stage.addEventListener('dragenter', event => {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  dragDepth++;
  stage.classList.add('dragging');
});
stage.addEventListener('dragover', event => {
  if (event.dataTransfer.types.includes('Files')) event.preventDefault();
});
stage.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) stage.classList.remove('dragging');
});
stage.addEventListener('drop', event => {
  event.preventDefault();
  dragDepth = 0;
  stage.classList.remove('dragging');
  openFile(event.dataTransfer.files[0]);
});

for (const name of ['keep', 'remove']) {
  byId(name).addEventListener('click', () => {
    mode = name;
    byId('keep').setAttribute('aria-pressed', String(mode === 'keep'));
    byId('remove').setAttribute('aria-pressed', String(mode === 'remove'));
    setView(false);
  });
}
byId('edit').addEventListener('click', () => setView(false));
byId('preview').addEventListener('click', () => setView(true));
function commitRegions(next) {
  undoStack.push(regions);
  redoStack.length = 0;
  regions = next;
  update();
}

function restoreRegions(from, to) {
  if (!from.length || stroke) return;
  to.push(regions);
  regions = from.pop();
  update();
}

const undo = () => restoreRegions(undoStack, redoStack);
const redo = () => restoreRegions(redoStack, undoStack);
byId('undo').addEventListener('click', undo);
byId('redo').addEventListener('click', redo);
byId('reset').addEventListener('click', () => {
  if (regions.length && !stroke) commitRegions([]);
});
document.addEventListener('keydown', event => {
  if (event.defaultPrevented || !event.ctrlKey || event.altKey || event.metaKey || event.shiftKey ||
      event.target.closest?.('input, textarea, select, [contenteditable]')) return;
  const key = event.key.toLowerCase();
  if (key === 'z' || key === 'y') {
    event.preventDefault();
    if (key === 'z') undo();
    else redo();
  }
});
byId('format').addEventListener('change', event => {
  const label = { png: 'PNG', jpeg: 'JPEG', webp: 'WebP' }[event.target.value];
  byId('download-button').querySelector('span').textContent = 'Download ' + label;
});
byId('download-button').addEventListener('click', async () => {
  if (!image) return;
  const format = byId('format').value;
  const name = filename.replace(/\.[^.]*$/, '');
  try {
    const output = document.createElement('canvas');
    output.width = image.naturalWidth;
    output.height = image.naturalHeight;
    composite(output, image);
    if (format === 'jpeg') {
      const context = output.getContext('2d');
      context.globalCompositeOperation = 'destination-over';
      context.fillStyle = '#fff';
      context.fillRect(0, 0, output.width, output.height);
    }
    const mime = 'image/' + format;
    const blob = await new Promise(resolve => output.toBlob(resolve, mime, .92));
    if (blob?.type !== mime) throw new Error('This browser could not export the selected format.');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = (name || 'image') + '.' + (format === 'jpeg' ? 'jpg' : format);
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  } catch (error) {
    status(error.message || 'The image could not be exported.');
  }
});

loadImage(new URL('./sample.jpg', import.meta.url)).then(sample => {
  if (!loading) setImage(sample, 'sample.jpg', 'Sample image');
}).catch(() => {
  if (!loading) status('Choose an image to get started');
});
