export function edgeMap(pixels, width, height) {
  const shade = new Float32Array(width * height);
  const edges = new Float32Array(shade.length);
  for (let i = 0; i < shade.length; i++) {
    const p = i * 4;
    shade[i] = (0.299 * pixels[p] + 0.587 * pixels[p + 1] + 0.114 * pixels[p + 2]) * pixels[p + 3] / 255;
  }
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const top = i - width;
      const bottom = i + width;
      const gx = shade[top + 1] + 2 * shade[i + 1] + shade[bottom + 1]
        - shade[top - 1] - 2 * shade[i - 1] - shade[bottom - 1];
      const gy = shade[bottom - 1] + 2 * shade[bottom] + shade[bottom + 1]
        - shade[top - 1] - 2 * shade[top] - shade[top + 1];
      const alpha = Math.hypot(pixels[(i + 1) * 4 + 3] - pixels[(i - 1) * 4 + 3],
        pixels[bottom * 4 + 3] - pixels[top * 4 + 3]);
      edges[i] = Math.max(Math.hypot(gx, gy) / 4, alpha);
    }
  }
  return edges;
}

export function snapPoint(point, edges, width, height, radius) {
  const px = Math.round(point.x);
  const py = Math.round(point.y);
  let best = point;
  let bestScore = 17;
  for (let y = Math.max(1, py - radius); y <= Math.min(height - 2, py + radius); y++) {
    for (let x = Math.max(1, px - radius); x <= Math.min(width - 2, px + radius); x++) {
      const distance = Math.hypot(x - px, y - py);
      if (distance > radius) continue;
      const score = Math.min(135, edges[y * width + x]) - distance * 80 / radius;
      if (score > bestScore) {
        best = { x, y };
        bestScore = score;
      }
    }
  }
  return best;
}
