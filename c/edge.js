// The stickers' white die-cut edge: the app's StickerEdge (assets/Stickers.kt). Runs as a worker, one picture at a time.

/** Squared distance from each pixel to the nearest set one (Felzenszwalb and Huttenlocher): columns, then rows. */
function distances(set, w, h) {
  const FAR = 4_000_000, d = new Float32Array(set.length), n = Math.max(w, h);
  for (let i = 0; i < d.length; i++) d[i] = set[i] ? 0 : FAR;
  const f = new Float32Array(n), at = new Int32Array(n), until = new Float32Array(n + 1);
  const line = (start, step, len) => {
    for (let i = 0; i < len; i++) f[i] = d[start + i * step];
    let k = 0;
    at[0] = 0; until[0] = -FAR; until[1] = FAR;
    for (let q = 1; q < len; q++) {
      let s;
      for (;;) { const r = at[k]; s = (f[q] - f[r] + (q * q - r * r)) / (2 * (q - r)); if (s > until[k] || k === 0) break; k--; }
      if (s <= until[k]) s = until[k];
      k++;
      at[k] = q; until[k] = s; until[k + 1] = FAR;
    }
    k = 0;
    for (let q = 0; q < len; q++) { while (until[k + 1] < q) k++; const r = at[k]; d[start + q * step] = (q - r) * (q - r) + f[r]; }
  };
  for (let x = 0; x < w; x++) line(x, w, h);
  for (let y = 0; y < h; y++) line(y * w, 1, w);
  return d;
}

/** Turns connected areas of [from] smaller than [under] pixels into the opposite. */
function flip(map, w, h, from, under) {
  const seen = new Uint8Array(map.length), queue = new Int32Array(map.length);
  for (let start = 0; start < map.length; start++) {
    if (map[start] !== from || seen[start]) continue;
    let end = 0;
    queue[end++] = start; seen[start] = 1;
    for (let k = 0; k < end; k++) {
      const x = queue[k] % w, y = (queue[k] / w) | 0;
      for (let ny = Math.max(0, y - 1); ny <= Math.min(h - 1, y + 1); ny++) for (let nx = Math.max(0, x - 1); nx <= Math.min(w - 1, x + 1); nx++) {
        const n = ny * w + nx;
        if (map[n] === from && !seen[n]) { seen[n] = 1; queue[end++] = n; }
      }
    }
    if (end < under) for (let k = 0; k < end; k++) map[queue[k]] = 1 - from;
  }
}

export const edgeFor = (side) => Math.max(2, Math.round(side * 0.05));

/**
 * How solid the white is at each pixel (0 to 255) of a canvas [edge] bigger on every side. Smooth like a die cut: stray
 * specks are left out, and gaps too narrow for a knife are filled, by growing the shape by more than the edge and
 * shrinking it back. [alpha]: the picture's own.
 */
export function outline(alpha, width, height, edge) {
  const fill = Math.max(2, Math.round(Math.max(width, height) * 0.07)), pad = edge + fill + 1, w = width + 2 * pad, h = height + 2 * pad;
  // Half-clear pixels (a Shadow aura) aren't part of the shape, unless there's nothing else.
  const shape = new Uint8Array(w * h);
  let size = 0;
  for (const limit of [115, 8]) {
    size = 0;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) size += shape[(y + pad) * w + x + pad] = alpha[y * width + x] >= limit ? 1 : 0;
    if (size) break;
  }
  if (size > 100) flip(shape, w, h, 1, Math.max(6, Math.floor(size / 250)));
  const toShape = distances(shape, w, h), grow = (edge + fill) ** 2, outside = new Uint8Array(w * h);
  for (let i = 0; i < outside.length; i++) outside[i] = toShape[i] > grow ? 1 : 0;
  flip(outside, w, h, 1, Math.floor(size / 60)); // small holes, e.g. between two legs
  const toOutside = distances(outside, w, h), outW = width + 2 * edge, cut = pad - edge, out = new Uint8ClampedArray(outW * (height + 2 * edge));
  for (let i = 0; i < out.length; i++) out[i] = Math.min(1, Math.max(0, Math.sqrt(toOutside[(((i / outW) | 0) + cut) * w + (i % outW) + cut]) - fill)) * 255;
  return out;
}

async function cut(urls) {
  let bitmap = null;
  for (const u of urls) { try { const r = await fetch(u); if (r.ok) { bitmap = await createImageBitmap(await r.blob()); break; } } catch { /* the next one */ } }
  if (!bitmap) throw new Error("no picture");
  const { width, height } = bitmap, edge = edgeFor(Math.max(width, height)), canvas = new OffscreenCanvas(width, height), g = canvas.getContext("2d", { willReadFrequently: true });
  g.drawImage(bitmap, 0, 0);
  const px = g.getImageData(0, 0, width, height).data, alpha = new Uint8Array(width * height);
  for (let i = 0; i < alpha.length; i++) alpha[i] = px[i * 4 + 3];
  const white = outline(alpha, width, height, edge);
  canvas.width = width + 2 * edge; canvas.height = height + 2 * edge;
  const out = g.createImageData(canvas.width, canvas.height);
  for (let i = 0; i < white.length; i++) { out.data[i * 4] = out.data[i * 4 + 1] = out.data[i * 4 + 2] = 255; out.data[i * 4 + 3] = white[i]; }
  g.putImageData(out, 0, 0);
  g.drawImage(bitmap, edge, edge);
  return canvas.convertToBlob();
}

if (typeof WorkerGlobalScope !== "undefined") onmessage = async ({ data }) => {
  try { postMessage({ url: data.url, blob: await cut(data.from) }); } catch (e) { postMessage({ url: data.url, error: String(e) }); }
};
