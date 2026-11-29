import { simplifyPoints, smoothJitters } from './outline-smoothing.js';
import { inwardNormal, moveOutline, nearestOutline, outlineHandle, refitOutline } from './outline-adjustment.js?v=smooth-outlines';
import { clipTo, cropEdits, extendEdits, imageLimits, initialEdits, paintMark, rectangle, trace, transformEdits, validSize, worldPoint } from './editor-geometry.js';
import { edgeMap, snapLiveStroke, snapOutline } from './edges.js?v=soft-snap';

const byId = id => document.getElementById(id);
const canvas = byId('canvas');
const ctx = canvas.getContext('2d');
const stage = byId('stage');
const markupCursor = byId('markup-cursor');
const frame = byId('frame');
const status = message => { byId('status').textContent = message; };
const source = document.createElement('canvas');
const result = document.createElement('canvas');
const markup = document.createElement('canvas');
const draft = document.createElement('canvas');
const mask = document.createElement('canvas');
const paddingLayer = document.createElement('canvas');
const sourceContext = source.getContext('2d', { willReadFrequently: true });
let image;
let edges;
let filename = 'sample.jpg';
let mode = 'keep';
let preview = false;
let edits;
let originalEdits;
let sourceEdits;
let editorMode = 'cutout';
let cropActive = false;
let adjusting = false;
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

function withWorld(context, paint) {
  const { width, height } = context.canvas;
  context.save();
  context.scale(width / edits.width, height / edits.height);
  context.transform(...edits.matrix);
  paint();
  context.restore();
}

function paintSource(context) {
  withWorld(context, () => {
    clipTo(context, edits.clip);
    const [brightness, contrast, saturation] = edits.filters;
    if (brightness !== 100 || contrast !== 100 || saturation !== 100) {
      context.filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)`;
    }
    context.drawImage(image, 0, 0);
  });
}

function maskLayer(context, offset = 0) {
  if (offset === edits.regions.length) return;
  const { width, height } = context.canvas;
  if (mask.width !== width) mask.width = width;
  if (mask.height !== height) mask.height = height;
  const maskContext = mask.getContext('2d');
  maskContext.clearRect(0, 0, width, height);
  if (offset || edits.regions[0].mode !== 'keep') maskContext.fillRect(0, 0, width, height);
  withWorld(maskContext, () => {
    for (let i = offset; i < edits.regions.length; i++) {
      const region = edits.regions[i];
      maskContext.globalCompositeOperation = region.mode === 'keep' ? 'source-over' : 'destination-out';
      trace(maskContext, region.points);
      maskContext.closePath();
      maskContext.fill('evenodd');
    }
  });
  context.globalCompositeOperation = 'destination-in';
  context.drawImage(mask, 0, 0);
  context.globalCompositeOperation = 'source-over';
}

function paintPadding(context, pads) {
  withWorld(context, () => {
    for (const pad of pads) {
      context.fillStyle = pad.color;
      context.fillRect(pad.x, pad.y, pad.width, pad.height);
    }
  });
}

function composite(target, cachedSource) {
  const { width, height } = target;
  const context = target.getContext('2d');
  context.clearRect(0, 0, width, height);
  if (cachedSource) context.drawImage(cachedSource, 0, 0);
  else paintSource(context);
  maskLayer(context);
  context.globalCompositeOperation = 'destination-over';
  // Margins added after a cutout stay visible until edited by another cutout.
  const groups = new Map();
  for (const pad of edits.padding) {
    if (!groups.has(pad.regionOffset)) groups.set(pad.regionOffset, []);
    groups.get(pad.regionOffset).push(pad);
  }
  for (const [offset, pads] of groups) {
    if (offset === edits.regions.length) {
      paintPadding(context, pads);
      continue;
    }
    if (paddingLayer.width !== width) paddingLayer.width = width;
    if (paddingLayer.height !== height) paddingLayer.height = height;
    const paddingContext = paddingLayer.getContext('2d');
    paddingContext.clearRect(0, 0, width, height);
    paintPadding(paddingContext, pads);
    maskLayer(paddingContext, offset);
    context.drawImage(paddingLayer, 0, 0);
  }
  context.globalCompositeOperation = 'source-over';
}

function renderMarkup(target) {
  const context = target.getContext('2d');
  context.clearRect(0, 0, target.width, target.height);
  withWorld(context, () => {
    for (const mark of edits.marks) paintMark(context, mark);
  });
}

function render() {
  if (!image) return;
  const { width, height } = canvas;
  ctx.clearRect(0, 0, width, height);
  const showCutout = !preview && editorMode === 'cutout';
  if (showCutout && edits.regions.length) {
    ctx.globalAlpha = .22;
    ctx.drawImage(source, 0, 0);
    ctx.globalAlpha = 1;
  }
  ctx.drawImage(result, 0, 0);
  if (!preview && stroke?.kind === 'markup') {
    const context = draft.getContext('2d');
    context.clearRect(0, 0, width, height);
    context.drawImage(markup, 0, 0);
    withWorld(context, () => paintMark(context, stroke.mark));
    ctx.drawImage(draft, 0, 0);
  } else ctx.drawImage(markup, 0, 0);
  if (preview) return;
  const scale = width / (canvas.getBoundingClientRect().width || width);
  if (showCutout) {
    const outlines = projectedOutlines();
    for (const [index, region] of edits.regions.entries()) {
      const dragged = stroke?.kind === 'adjust' && stroke.region === index;
      trace(ctx, dragged ? stroke.adjusted : outlines[index]);
      ctx.closePath();
      paintOutline(region.mode, scale);
      if (dragged) {
        const { x, y } = stroke.points[0];
        ctx.beginPath();
        ctx.arc(x, y, 4 * scale, 0, Math.PI * 2);
        ctx.fillStyle = '#fff';
        ctx.fill();
        ctx.lineWidth = 1.5 * scale;
        ctx.strokeStyle = '#1e261f';
        ctx.stroke();
      }
    }
    if (stroke?.kind === 'cutout') {
      trace(ctx, smoothJitters(stroke.snapped || stroke.points, stroke.tolerance));
      paintOutline(stroke.mode, scale);
    }
  }
  if (stroke?.kind === 'crop') {
    const box = rectangle(stroke.start, stroke.end);
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.width, box.height);
    paintOutline('keep', scale);
  }
}

function projectedOutlines() {
  const matrix = new DOMMatrix(edits.matrix);
  return edits.regions.map(region => region.points.map(point => {
    const { x, y } = matrix.transformPoint(point);
    return { x: x * canvas.width / edits.width, y: y * canvas.height / edits.height };
  }));
}

function setAdjust(active) {
  adjusting = active;
  byId('adjust-outline').setAttribute('aria-pressed', String(active));
  stage.classList.toggle('adjusting', active);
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
  const { width, height } = edits;
  const scale = Math.min(1, 1100 / Math.max(width, height));
  const displayWidth = Math.max(1, Math.round(width * scale));
  const displayHeight = Math.max(1, Math.round(height * scale));
  for (const layer of [canvas, source, result, markup, draft]) {
    if (layer.width !== displayWidth) layer.width = displayWidth;
    if (layer.height !== displayHeight) layer.height = displayHeight;
  }
  if (!sourceEdits || sourceEdits.width !== width || sourceEdits.height !== height || sourceEdits.matrix !== edits.matrix ||
      sourceEdits.clip !== edits.clip || sourceEdits.filters !== edits.filters) {
    sourceContext.clearRect(0, 0, displayWidth, displayHeight);
    paintSource(sourceContext);
    edges = edgeMap(sourceContext.getImageData(0, 0, displayWidth, displayHeight).data, displayWidth, displayHeight);
    sourceEdits = edits;
  }
  composite(result, source);
  renderMarkup(markup);
  fit();
  render();
  byId('dimensions').textContent = width + ' × ' + height + ' px';
  byId('undo').disabled = !undoStack.length;
  byId('redo').disabled = !redoStack.length;
  byId('reset').disabled = edits === originalEdits;
  byId('clear-markup').disabled = !edits.marks.length;
  byId('adjust-outline').disabled = !edits.regions.length;
  if (!edits.regions.length) setAdjust(false);
  editorStatus();
}

function editorStatus() {
  const count = edits?.regions.length || 0;
  const message = editorMode === 'cutout'
    ? (adjusting ? 'Drag any part of an outline' : count ? count + (count === 1 ? ' region selected' : ' regions selected') : 'Draw to select a region')
    : editorMode === 'markup' ? (byId('markup-tool').value === 'text' ? 'Enter text, then tap to place it' : 'Draw on the image')
      : cropActive ? 'Drag a box to crop' : 'Choose a canvas tool';
  status(message);
}

function setView(isPreview) {
  hideMarkupCursor();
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
  if (!validSize(width, height)) throw new Error(imageLimits);
  image = decoded;
  filename = name;
  edits = originalEdits = initialEdits(width, height);
  sourceEdits = null;
  undoStack.length = 0;
  redoStack.length = 0;
  stroke = undefined;
  if (cropActive) setCrop(false);
  setAdjust(false);
  byId('name').textContent = label;
  byId('placeholder').hidden = true;
  byId('download-button').disabled = false;
  frame.hidden = false;
  update();
  setView(false);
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

function outputPoint(point) {
  return { x: point.x * edits.width / canvas.width, y: point.y * edits.height / canvas.height };
}

function markupSize() {
  return Math.max(1, Math.min(500, byId('mark-size').valueAsNumber || 1));
}

function hideMarkupCursor() {
  markupCursor.hidden = true;
  stage.classList.remove('show-markup-cursor');
}

function positionMarkupCursor(event) {
  if (!image || preview || editorMode !== 'markup' || event.pointerType === 'touch') {
    hideMarkupCursor();
    return;
  }
  const bounds = canvas.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom) {
    hideMarkupCursor();
    return;
  }
  const stageBounds = stage.getBoundingClientRect();
  const mark = stroke?.kind === 'markup' ? stroke.mark : null;
  const tool = mark?.tool ?? byId('markup-tool').value;
  const diameter = (mark?.size ?? markupSize()) * bounds.width / edits.width;
  markupCursor.dataset.shape = tool === 'text' ? 'text' : tool === 'eraser' ? 'eraser' : 'stroke';
  markupCursor.toggleAttribute('data-small', diameter < 4);
  markupCursor.style.left = event.clientX - stageBounds.left - stage.clientLeft + 'px';
  markupCursor.style.top = event.clientY - stageBounds.top - stage.clientTop + 'px';
  markupCursor.style.setProperty('--cursor-size', diameter + 'px');
  markupCursor.style.setProperty('--cursor-color', mark?.color ?? byId('mark-color').value);
  markupCursor.hidden = false;
  stage.classList.add('show-markup-cursor');
}

function createMark(point) {
  const tool = byId('markup-tool').value;
  const { a, b, c, d, e, f } = new DOMMatrix(edits.matrix).inverse();
  return {
    tool,
    matrix: [a, b, c, d, e, f],
    points: [outputPoint(point)],
    color: byId('mark-color').value,
    size: markupSize(),
    opacity: Number(byId('mark-opacity').value) / 100,
    fill: byId('mark-fill').checked,
    text: byId('mark-text').value.trim(),
    font: byId('mark-font').value,
  };
}

canvas.addEventListener('pointerdown', event => {
  if (!image || preview || stroke || event.button !== 0 || !event.isPrimary) return;
  const rect = canvas.getBoundingClientRect();
  const point = eventPoint(event, rect);
  if (editorMode === 'canvas') {
    if (!cropActive) return;
    stroke = { kind: 'crop', pointer: event.pointerId, start: point, end: point };
  } else if (editorMode === 'markup') {
    const mark = createMark(point);
    if (mark.tool === 'text') {
      if (!mark.text) {
        byId('mark-text').focus();
        return;
      }
      commit({ ...edits, marks: [...edits.marks, mark] });
      return;
    }
    stroke = { kind: 'markup', pointer: event.pointerId, mark };
  } else if (adjusting) {
    const scale = canvas.width / rect.width;
    const outlines = projectedOutlines();
    const hit = nearestOutline(outlines, point, (event.pointerType === 'touch' ? 18 : 12) * scale);
    if (!hit) {
      status('Start your drag on an outline.');
      return;
    }
    const handle = outlineHandle(outlines[hit.region], hit, 38 * scale);
    stroke = {
      kind: 'adjust', pointer: event.pointerId, region: hit.region, start: point, handle,
      points: handle, adjusted: handle, moved: false, normal: inwardNormal(handle), tolerance: 1.5 * scale,
      refitRadius: byId('snap').checked ? Math.max(2, Math.min(16, Math.round(7 * scale))) : 0,
    };
  } else {
    const radius = byId('snap').checked ? Math.max(2, Math.min(28, Math.round(11 * canvas.width / rect.width))) : 0;
    stroke = { kind: 'cutout', mode, points: [], snapped: radius ? [] : null, last: point, radius, tolerance: 1.5 * canvas.width / rect.width, pointer: event.pointerId };
    addPoint(point);
  }
  canvas.focus({ preventScroll: true });
  canvas.setPointerCapture(event.pointerId);
  render();
});

function trackPointer(event) {
  if (stroke.kind === 'cutout') {
    extendStroke(event);
    return;
  }
  const point = eventPoint(event, canvas.getBoundingClientRect());
  if (stroke.kind === 'adjust') {
    const dx = point.x - stroke.start.x;
    const dy = point.y - stroke.start.y;
    stroke.moved = Math.hypot(dx, dy) > .25;
    stroke.points = moveOutline(stroke.handle, dx, dy, canvas.width, canvas.height);
    stroke.inward = dx * stroke.normal.x + dy * stroke.normal.y > 0;
    stroke.adjusted = refitOutline(stroke.points, stroke.handle, edges, canvas.width, canvas.height, 0, stroke.tolerance, stroke.inward);
    return;
  }
  if (stroke.kind === 'crop') {
    stroke.end = point;
    return;
  }
  const { points, tool } = stroke.mark;
  const next = outputPoint(point);
  const last = points.at(-1);
  if (next.x === last.x && next.y === last.y) return;
  if (tool === 'brush' || tool === 'eraser') points.push(next);
  else points[1] = next;
}

canvas.addEventListener('pointerenter', positionMarkupCursor);
canvas.addEventListener('pointerleave', hideMarkupCursor);
canvas.addEventListener('pointercancel', hideMarkupCursor);
canvas.addEventListener('pointermove', event => {
  positionMarkupCursor(event);
  if (stroke?.pointer !== event.pointerId) return;
  const samples = event.getCoalescedEvents?.();
  for (const sample of samples?.length ? samples : [event]) trackPointer(sample);
  render();
});
canvas.addEventListener('pointerup', event => {
  if (stroke?.pointer !== event.pointerId) return;
  trackPointer(event);
  const gesture = stroke;
  stroke = undefined;
  if (gesture.kind === 'adjust') {
    if (gesture.moved) {
      const fitted = refitOutline(gesture.points, gesture.handle, edges, canvas.width, canvas.height, gesture.refitRadius, gesture.tolerance, gesture.inward);
      const points = fitted.map(point => worldPoint(outputPoint(point), edits));
      const regions = edits.regions.map((region, index) => index === gesture.region ? { ...region, points } : region);
      commit({ ...edits, regions });
    } else render();
    return;
  }
  if (gesture.kind === 'markup') {
    const { mark } = gesture;
    if (mark.points.length > 1 || mark.tool === 'brush' || mark.tool === 'eraser') {
      commit({ ...edits, marks: [...edits.marks, mark] });
    } else render();
    return;
  }
  if (gesture.kind === 'crop') {
    const start = outputPoint(gesture.start);
    const end = outputPoint(gesture.end);
    const round = ({ x, y }) => ({ x: Math.round(x), y: Math.round(y) });
    const box = rectangle(round(start), round(end));
    if (box.width >= 1 && box.height >= 1) {
      setCrop(false);
      commit(cropEdits(edits, box));
    } else render();
    return;
  }
  if (gesture.points.length < 3) {
    render();
    status('Draw around an area before releasing.');
    return;
  }
  const completed = gesture.radius
    ? snapOutline(gesture.points, edges, canvas.width, canvas.height, gesture.radius)
    : gesture.points;
  const smoothed = smoothJitters(completed, gesture.tolerance);
  const simplified = simplifyPoints(smoothed, gesture.tolerance / 2);
  const points = (simplified.length >= 3 ? simplified : smoothed).map(point => worldPoint(outputPoint(point), edits));
  commit({ ...edits, regions: [...edits.regions, { mode: gesture.mode, points }] });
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
    setAdjust(false);
    editorStatus();
    byId('keep').setAttribute('aria-pressed', String(mode === 'keep'));
    byId('remove').setAttribute('aria-pressed', String(mode === 'remove'));
    setView(false);
  });
}
byId('adjust-outline').addEventListener('click', () => {
  if (stroke || !edits?.regions.length) return;
  setAdjust(!adjusting);
  setView(false);
  editorStatus();
});
byId('edit').addEventListener('click', () => setView(false));
byId('preview').addEventListener('click', () => setView(true));
function commit(next) {
  undoStack.push(edits);
  redoStack.length = 0;
  edits = next;
  update();
}

function restore(from, to) {
  if (!from.length || stroke) return;
  to.push(edits);
  edits = from.pop();
  setCrop(false);
  update();
}

byId('clear-markup').addEventListener('click', () => {
  if (edits?.marks.length && !stroke) commit({ ...edits, marks: [] });
});

byId('undo').addEventListener('click', () => restore(undoStack, redoStack));
byId('redo').addEventListener('click', () => restore(redoStack, undoStack));
byId('reset').addEventListener('click', () => {
  if (image && edits !== originalEdits && !stroke) {
    setCrop(false);
    commit(originalEdits);
  }
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && adjusting && editorMode === 'cutout' && !byId('canvas-dialog').open) {
    if (stroke?.kind === 'adjust') stroke = undefined;
    setAdjust(false);
    editorStatus();
    render();
    return;
  }
  if (byId('canvas-dialog').open || event.defaultPrevented || !event.ctrlKey || event.altKey || event.metaKey || event.shiftKey ||
      event.target.closest?.('input, textarea, select, [contenteditable]')) return;
  const key = event.key.toLowerCase();
  if (key === 'z' || key === 'y') {
    event.preventDefault();
    if (key === 'z') restore(undoStack, redoStack);
    else restore(redoStack, undoStack);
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
    output.width = edits.width;
    output.height = edits.height;
    composite(output);
    if (edits.regions.length) mask.width = mask.height = 0;
    paddingLayer.width = paddingLayer.height = 0;
    if (edits.marks.length) {
      const overlay = document.createElement('canvas');
      overlay.width = output.width;
      overlay.height = output.height;
      renderMarkup(overlay);
      output.getContext('2d').drawImage(overlay, 0, 0);
    }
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

function setCrop(active) {
  cropActive = active;
  byId('crop-image').setAttribute('aria-pressed', String(active));
  if (active) setView(false);
  editorStatus();
}

for (const button of document.querySelectorAll('[data-editor-mode]')) {
  button.addEventListener('click', () => {
    if (stroke) return;
    editorMode = button.dataset.editorMode;
    setAdjust(false);
    for (const item of document.querySelectorAll('[data-editor-mode]')) {
      const selected = item === button;
      item.setAttribute('aria-pressed', String(selected));
      byId(item.dataset.editorMode + '-options').hidden = !selected;
    }
    setCrop(false);
    setView(false);
  });
}
byId('markup-tool').addEventListener('change', event => {
  const tool = event.target.value;
  byId('mark-fill-option').hidden = !['rectangle', 'ellipse'].includes(tool);
  byId('text-options').hidden = tool !== 'text';
  byId('size-label').textContent = tool === 'text' ? 'Size' : 'Width';
  if (tool === 'text' && byId('mark-size').valueAsNumber < 12) byId('mark-size').value = '24';
  setView(false);
  editorStatus();
});

const canvasDialog = byId('canvas-dialog');
let applyCanvas;
function canvasOptions(title, fields, apply) {
  if (!image || stroke) return;
  applyCanvas = apply;
  byId('canvas-dialog-title').textContent = title;
  byId('canvas-error').textContent = '';
  byId('canvas-fields').replaceChildren(...fields.map(({ name, label, value, min = 0, max = 8192, options, type }) => {
    const wrapper = document.createElement('label');
    wrapper.textContent = label;
    const control = document.createElement(options ? 'select' : 'input');
    control.name = name;
    if (options) {
      for (const [key, text] of options) control.add(new Option(text, key));
    } else {
      control.type = type || 'number';
      if (control.type === 'number') {
        control.min = min;
        control.max = max;
        control.required = true;
      }
    }
    control.value = value;
    wrapper.append(control);
    return wrapper;
  }));
  canvasDialog.showModal();
}
byId('canvas-form').addEventListener('submit', event => {
  event.preventDefault();
  try {
    const next = applyCanvas(Object.fromEntries(new FormData(event.currentTarget)));
    canvasDialog.close();
    if (next !== edits) commit(next);
  } catch (error) {
    byId('canvas-error').textContent = error.message;
  }
});
byId('cancel-canvas').addEventListener('click', () => canvasDialog.close());

byId('expand-image').addEventListener('click', () => {
  canvasOptions('Extend canvas', [
    ...['top', 'right', 'bottom', 'left'].map(name => ({ name, label: name[0].toUpperCase() + name.slice(1) + ' (px)', value: 0 })),
    { name: 'fill', label: 'Fill', value: 'white', options: [['white', 'White'], ['transparent', 'Transparent'], ['color', 'Custom color']] },
    { name: 'color', label: 'Custom color', value: '#ffffff', type: 'color' },
  ], ({ fill, color, ...values }) => {
    const sides = Object.fromEntries(Object.entries(values).map(([side, amount]) => [side, Number(amount)]));
    if (!Object.values(sides).some(Boolean)) return edits;
    return extendEdits(edits, sides, fill === 'transparent' ? null : fill === 'color' ? color : '#fff');
  });
});
byId('resize-image').addEventListener('click', () => {
  canvasOptions('Resize image', [
    { name: 'width', label: 'Width (px)', value: edits?.width, min: 1 },
    { name: 'height', label: 'Height (px)', value: edits?.height, min: 1 },
  ], values => {
    const width = Number(values.width);
    const height = Number(values.height);
    return width === edits.width && height === edits.height ? edits
      : transformEdits(edits, width, height, [width / edits.width, 0, 0, height / edits.height, 0, 0]);
  });
});
byId('adjust-image').addEventListener('click', () => {
  canvasOptions('Adjust color', ['Brightness', 'Contrast', 'Saturation'].map((label, i) => ({
    name: label, label: label + ' (%)', value: edits?.filters[i], max: 250,
  })), values => {
    const filters = Object.values(values).map(Number);
    return filters.every((value, i) => value === edits.filters[i]) ? edits : { ...edits, filters };
  });
});
byId('crop-image').addEventListener('click', () => { if (image && !stroke) setCrop(!cropActive); });
for (const [id, transform] of Object.entries({
  'rotate-image': ({ width, height }) => transformEdits(edits, height, width, [0, 1, -1, 0, height, 0]),
  'flip-horizontal': ({ width, height }) => transformEdits(edits, width, height, [-1, 0, 0, 1, width, 0]),
  'flip-vertical': ({ width, height }) => transformEdits(edits, width, height, [1, 0, 0, -1, 0, height]),
})) {
  byId(id).addEventListener('click', () => { if (image && !stroke) commit(transform(edits)); });
}

async function openInitialImage() {
  const url = new URL(location.href);
  const id = url.searchParams.get('edit');
  if (id) {
    url.searchParams.delete('edit');
    history.replaceState(history.state, '', url);
    try {
      const { receiveEditorImage } = await import('./image-handoff.js');
      const file = await receiveEditorImage(id);
      if (file && !loading) {
        await openFile(file);
        return;
      }
    } catch {
      // The regular file picker is still available if storage is unavailable.
    }
  }
  try {
    const sample = await loadImage(new URL('./sample.jpg', import.meta.url));
    if (!loading) setImage(sample, 'sample.jpg', 'Sample image');
  } catch {
    if (!loading) status('Choose an image to get started');
  }
}
openInitialImage();
