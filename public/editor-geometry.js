export const imageLimits = 'Choose dimensions up to 8,192 pixels per side and 40 megapixels.';

export function validSize(width, height) {
  return Number.isInteger(width) && Number.isInteger(height) &&
    width > 0 && height > 0 && width <= 8192 && height <= 8192 && width * height <= 40_000_000;
}

export function initialEdits(width, height) {
  return { width, height, matrix: [1, 0, 0, 1, 0, 0], padding: [], regions: [], marks: [], filters: [100, 100, 100] };
}

export function transformEdits(edits, width, height, matrix) {
  if (!validSize(width, height)) throw new Error(imageLimits);
  const { a, b, c, d, e, f } = new DOMMatrix(matrix).multiply(new DOMMatrix(edits.matrix));
  return { ...edits, width, height, matrix: [a, b, c, d, e, f] };
}

export function worldPoint(point, edits) {
  const { x, y } = new DOMMatrix(edits.matrix).inverse().transformPoint(point);
  return { x, y };
}

export function rectangle(a, b) {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) };
}

export function extendEdits(edits, { top, right, bottom, left }, color) {
  const { width, height } = edits;
  const expanded = transformEdits(edits, width + left + right, height + top + bottom, [1, 0, 0, 1, left, top]);
  if (!color) return expanded;
  const strips = [
    [-left, -top, expanded.width, top],
    [-left, height, expanded.width, bottom],
    [-left, 0, left, height],
    [width, 0, right, height],
  ];
  const padding = strips.filter(([, , w, h]) => w > 0 && h > 0).map(([x, y, w, h]) => ({
    ...rectangle(worldPoint({ x, y }, edits), worldPoint({ x: x + w, y: y + h }, edits)),
    color, regionOffset: edits.regions.length,
  }));
  return { ...expanded, padding: [...edits.padding, ...padding] };
}

export function trace(context, points) {
  context.beginPath();
  context.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) context.lineTo(points[i].x, points[i].y);
}

export function paintMark(context, mark) {
  const start = mark.points[0];
  const end = mark.points.at(-1);
  context.save();
  clipTo(context, mark.clip);
  context.transform(...mark.matrix);
  context.strokeStyle = context.fillStyle = mark.color;
  context.lineWidth = mark.size;
  context.lineCap = context.lineJoin = 'round';
  context.globalAlpha = mark.opacity;
  if (mark.tool === 'eraser') context.globalCompositeOperation = 'destination-out';
  if (mark.tool === 'text') {
    context.font = mark.size + 'px ' + mark.font;
    context.textBaseline = 'top';
    mark.text.split('\n').forEach((line, i) => context.fillText(line, start.x, start.y + i * mark.size * 1.2));
  } else if (mark.tool === 'brush' || mark.tool === 'eraser') {
    if (mark.points.length === 1) {
      context.beginPath();
      context.arc(start.x, start.y, mark.size / 2, 0, Math.PI * 2);
      context.fill();
    } else {
      trace(context, mark.points);
      context.stroke();
    }
  } else {
    const box = rectangle(start, end);
    context.beginPath();
    if (mark.tool === 'rectangle') context.rect(box.x, box.y, box.width, box.height);
    if (mark.tool === 'ellipse') context.ellipse(box.x + box.width / 2, box.y + box.height / 2,
      box.width / 2, box.height / 2, 0, 0, Math.PI * 2);
    if (mark.tool === 'line' || mark.tool === 'arrow') {
      context.moveTo(start.x, start.y);
      context.lineTo(end.x, end.y);
      if (mark.tool === 'arrow') {
        const angle = Math.atan2(end.y - start.y, end.x - start.x);
        const length = Math.min(Math.hypot(end.x - start.x, end.y - start.y) / 2, Math.max(9, mark.size * 3));
        for (const direction of [-1, 1]) {
          context.moveTo(end.x, end.y);
          context.lineTo(end.x - length * Math.cos(angle + direction * .55), end.y - length * Math.sin(angle + direction * .55));
        }
      }
    }
    if (mark.fill && (mark.tool === 'rectangle' || mark.tool === 'ellipse')) context.fill();
    else context.stroke();
  }
  context.restore();
}

function intersection(a, b) {
  if (!a) return b;
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  return { x, y, width: Math.max(0, Math.min(a.x + a.width, b.x + b.width) - x),
    height: Math.max(0, Math.min(a.y + a.height, b.y + b.height) - y) };
}

export function cropEdits(edits, area) {
  const { x, y, width, height } = area;
  const bounds = rectangle(worldPoint({ x, y }, edits), worldPoint({ x: x + width, y: y + height }, edits));
  const cropped = transformEdits(edits, width, height, [1, 0, 0, 1, -x, -y]);
  return {
    ...cropped,
    clip: intersection(edits.clip, bounds),
    marks: edits.marks.map(mark => ({ ...mark, clip: intersection(mark.clip, bounds) })),
    padding: edits.padding.map(pad => ({ ...pad, ...intersection(pad, bounds) })),
  };
}

export function clipTo(context, box) {
  if (!box) return;
  context.beginPath();
  context.rect(box.x, box.y, box.width, box.height);
  context.clip();
}
