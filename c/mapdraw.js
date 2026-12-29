// Draws map tiles in the app's own style, from OpenStreetMap shapes (served by OpenFreeMap) and open elevation data.
// A port of the app's core/VectorTile.kt, core/Contours.kt and ui/collection/MapTiles.kt. Runs in a worker
// (mapworker.js) where the browser can draw there, else on the page.

/** A tile is this wide at its own zoom: twice the usual, so there are fewer to fetch. */
export const SIDE = 512;
/** Height samples kept around a tile. */
const PAD = 4;
/** Metres between contour lines at each zoom; 0 for none. */
const CONTOUR_STEPS = [0, 0, 0, 0, 1000, 500, 400, 200, 100, 100, 50, 40, 20, 20, 10];
const LAYERS = new Set(["water", "waterway", "landcover", "landuse", "park", "boundary", "transportation", "place"]);
const DAY = { land: "#DDE8C4", wood: "#CFDFAE", town: "#E9EBCF", water: "#A6D0DC", contour: "#C49E6B", road: "#FFFFFF", trail: "#4A2F1B", border: "#8A6A4A" };
const NIGHT = { land: "#262B1B", wood: "#1F2716", town: "#302F20", water: "#1D3F4B", contour: "#57472B", road: "#4D3F2E", trail: "#D9C7A8", border: "#A08C6E" };

const canvas = (side) => {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(side, side);
  const c = document.createElement("canvas");
  c.width = c.height = side;
  return c;
};

// ---- shapes (Mapbox Vector Tile, a small protobuf) ----

class Reader {
  constructor(data, at = 0, end = data.length) { this.data = data; this.at = at; this.end = end; }
  varint() {
    let value = 0, scale = 1;
    while (this.at < this.end) {
      const b = this.data[this.at++];
      value += (b & 0x7f) * scale;
      if (b < 0x80) break;
      scale *= 128;
    }
    return value;
  }
  zigzag() { const n = this.varint(); return n % 2 ? -(n + 1) / 2 : n / 2; }
  chunk() {
    const size = this.varint(), at = this.at;
    if (at + size > this.end) throw new Error("cut off");
    this.at += size;
    return new Reader(this.data, at, at + size);
  }
  text() { const c = this.chunk(); return new TextDecoder().decode(this.data.subarray(c.at, c.end)); }
  skip(wire) {
    if (wire === 0) this.varint(); else if (wire === 1) this.at += 8; else if (wire === 2) this.chunk(); else if (wire === 5) this.at += 4; else throw new Error("wire type " + wire);
  }
  /** Runs [field] for every field; it returns false for one it didn't read. */
  fields(field) { while (this.at < this.end) { const key = this.varint(); if (field(key >>> 3) === false) this.skip(key & 7); } }
}

const POINT = 1, LINE = 2, AREA = 3;

class Feature {
  constructor(layer) { this.layer = layer; this.tags = []; this.shape = 0; this.from = this.to = 0; }
  tag(name) { const { keys, values } = this.layer; for (let i = 0; i + 1 < this.tags.length; i += 2) if (keys[this.tags[i]] === name) return values[this.tags[i + 1]]; return undefined; }
  /** The points, lines or rings, each as x, y, x, y... with the tile running from 0 to 1. Rings aren't closed. */
  parts() {
    const out = [];
    let part = null, x = 0, y = 0;
    const r = new Reader(this.layer.data, this.from, this.to), extent = this.layer.extent;
    while (r.at < r.end) {
      const command = r.varint(), id = command & 7;
      if (id !== 1 && id !== 2) continue;
      for (let n = command >>> 3; n > 0 && r.at < r.end; n--) {
        x += r.zigzag(); y += r.zigzag();
        if (id === 1 || !part) out.push(part = []);
        part.push(x / extent, y / extent);
      }
    }
    return out;
  }
}

function parseTile(data) {
  const layers = {};
  const r = new Reader(data);
  r.fields((f) => {
    if (f !== 3) return false;
    const c = r.chunk();
    const layer = { data, extent: 4096, keys: [], values: [], features: [] };
    let name = "";
    const head = new Reader(data, c.at, c.end);
    head.fields((g) => { if (g !== 1) return false; name = head.text(); });
    if (!LAYERS.has(name)) return;
    c.fields((g) => {
      if (g === 2) layer.features.push(feature(c.chunk(), layer));
      else if (g === 3) layer.keys.push(c.text());
      else if (g === 4) layer.values.push(value(c.chunk()));
      else if (g === 5) layer.extent = Math.max(1, c.varint());
      else return false;
    });
    layers[name] = layer.features;
  });
  return (name) => layers[name] || [];
}

function feature(r, layer) {
  const f = new Feature(layer);
  r.fields((g) => {
    if (g === 2) { const c = r.chunk(); while (c.at < c.end) f.tags.push(c.varint()); }
    else if (g === 3) f.shape = r.varint();
    else if (g === 4) { const c = r.chunk(); f.from = c.at; f.to = c.end; }
    else return false;
  });
  return f;
}

function value(r) {
  let v;
  r.fields((g) => {
    if (g === 1) v = r.text();
    else if (g === 2) { v = new DataView(r.data.buffer, r.data.byteOffset + r.at, 4).getFloat32(0, true); r.at += 4; }
    else if (g === 3) { v = new DataView(r.data.buffer, r.data.byteOffset + r.at, 8).getFloat64(0, true); r.at += 8; }
    else if (g === 4 || g === 5) v = r.varint();
    else if (g === 6) v = r.zigzag();
    else if (g === 7) v = r.varint() !== 0;
    else return false;
  });
  return v;
}

// ---- heights ----

/** Heights in metres on a square grid. Past its edges it carries on the slope, so lines run up to a tile's border. */
class HeightGrid {
  constructor(side, heights) { this.side = side; this.h = heights; }
  at(x, y) {
    const n = this.side - 1, clamp = (v) => (v < 0 ? 0 : v > n ? n : v);
    const cx = clamp(x), cy = clamp(y), here = this.h[cy * this.side + cx];
    if (cx === x && cy === y) return here;
    return 2 * here - this.h[clamp(2 * cy - y) * this.side + clamp(2 * cx - x)];
  }
  /** Evens out small bumps (buildings, noise), which would make jittery lines. */
  smoothed(times = 2) {
    let g = this;
    const n = this.side;
    for (; times > 0; times--) {
      const from = g, out = new Float32Array(n * n);
      for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
        out[i] = (4 * from.at(x, y) + 2 * (from.at(x - 1, y) + from.at(x + 1, y) + from.at(x, y - 1) + from.at(x, y + 1)) +
          from.at(x - 1, y - 1) + from.at(x + 1, y - 1) + from.at(x - 1, y + 1) + from.at(x + 1, y + 1)) / 16;
      }
      g = new HeightGrid(n, out);
    }
    return g;
  }
  /** Contour lines every [step] metres above sea level, as short pieces. Where they'd run together, only every fifth is kept. */
  contours(step, edge, piece) {
    const s = this.side, from = Math.floor(edge * s - 0.5), to = Math.ceil((1 - edge) * s - 0.5);
    for (let y = from; y < to; y++) for (let x = from; x < to; x++) {
      const a = this.at(x, y), b = this.at(x + 1, y), c = this.at(x + 1, y + 1), d = this.at(x, y + 1);
      const low = Math.min(a, b, c, d), high = Math.max(a, b, c, d);
      if (high < step) continue;
      const every = high - low > step ? step * 5 : step;
      for (let h = Math.max(1, Math.ceil(low / every)) * every; h <= high; h += every) {
        const p = [];
        const cut = (u, v, x1, y1, x2, y2) => {
          if ((u < h) === (v < h)) return;
          const t = (h - u) / (v - u);
          p.push((x + 0.5 + x1 + (x2 - x1) * t) / s, (y + 0.5 + y1 + (y2 - y1) * t) / s);
        };
        cut(a, b, 0, 0, 1, 0); cut(b, c, 1, 0, 1, 1); cut(c, d, 1, 1, 0, 1); cut(d, a, 0, 1, 0, 0);
        if (p.length >= 4) piece(p[0], p[1], p[2], p[3]);
        if (p.length === 8) piece(p[4], p[5], p[6], p[7]);
      }
    }
  }
}

/** Heights for a square twice as wide as a tile, so neighbours share one download. Null when there are none. */
const squares = new Map();
function square(z, x, y) {
  const key = `${z}/${x}/${y}`;
  let job = squares.get(key);
  if (!job) {
    job = loadSquare(key).catch(() => { squares.delete(key); return null; });
    squares.set(key, job);
    if (squares.size > 24) squares.delete(squares.keys().next().value);
  }
  return job;
}
async function loadSquare(key) {
  const r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${key}.png`);
  if (!r.ok) throw new Error(String(r.status));
  const image = await createImageBitmap(await r.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const g = canvas(image.width).getContext("2d", { willReadFrequently: true });
  g.drawImage(image, 0, 0);
  const rgb = g.getImageData(0, 0, image.width, image.height).data;
  const heights = new Float32Array(rgb.length / 4);
  for (let i = 0; i < heights.length; i++) heights[i] = rgb[i * 4] * 256 + rgb[i * 4 + 1] - 32768 + rgb[i * 4 + 2] / 256;
  return new HeightGrid(image.width, heights);
}

/** Heights under one tile and a little around it, smoothed. */
async function heightsFor(tile) {
  const z = tile.z - 1, count = 2 ** z, right = tile.x % 2, lower = tile.y % 2;
  const px = tile.x >> 1, py = tile.y >> 1;
  // A tile fills a quarter of its square, so it only touches the neighbours on its own side.
  const near = new Map();
  await Promise.all([0, right * 2 - 1].flatMap((dx) => [0, lower * 2 - 1].map(async (dy) => {
    if (py + dy >= 0 && py + dy < count) near.set(`${dx},${dy}`, await square(z, (((px + dx) % count) + count) % count, py + dy));
  })));
  const middle = near.get("0,0");
  if (!middle) return null;
  const side = middle.side, half = side / 2, n = half + 2 * PAD, out = new Float32Array(n * n);
  for (let j = 0, i = 0; j < n; j++) for (let k = 0; k < n; k++, i++) {
    const x = right * half + k - PAD, y = lower * half + j - PAD, sx = Math.floor(x / side), sy = Math.floor(y / side);
    const g = near.get(`${sx},${sy}`);
    out[i] = g && g.side === side ? g.at(x - sx * side, y - sy * side) : middle.at(x, y);
  }
  return new HeightGrid(n, out).smoothed();
}

// ---- downloads ----

let address = null;
/** Where shapes are served: new map versions come out weekly under a new address. */
const shapesAddress = () => (address ??= fetch("https://tiles.openfreemap.org/planet").then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then((j) => j.tiles[0]).catch((e) => { address = null; throw e; }));

async function shapes({ z, x, y }) {
  const url = (await shapesAddress()).replace("{z}", z).replace("{x}", x).replace("{y}", y);
  const r = await fetch(url);
  if (r.status !== 200 && r.status !== 204) throw new Error("map tile: " + r.status);
  return parseTile(new Uint8Array(await r.arrayBuffer()));
}

/** { image, labels, whole }: [whole] is false when the contour lines couldn't be fetched. */
export async function drawTile(key, pixels) {
  const step = CONTOUR_STEPS[key.z] ?? 20;
  const heights = step ? heightsFor(key).catch(() => null) : null;
  const tile = await shapes(key);
  const grid = await heights;
  const c = canvas(pixels);
  paint(c.getContext("2d", { alpha: false }), tile, grid, step, key, pixels);
  return { image: c.transferToImageBitmap ? c.transferToImageBitmap() : c, labels: labels(tile, key), whole: !step || !!grid };
}

function paint(g, tile, grid, step, { z, dark }, pixels) {
  const c = dark ? NIGHT : DAY, dot = pixels / SIDE;
  const trace = (p, close = false) => {
    if (p.length < 4) return;
    g.moveTo(p[0] * pixels, p[1] * pixels);
    for (let i = 2; i < p.length; i += 2) g.lineTo(p[i] * pixels, p[i + 1] * pixels);
    if (close) g.closePath();
  };
  const areas = (layer, color, only = () => true) => {
    g.fillStyle = color;
    for (const f of tile(layer)) if (f.shape === AREA && only(f)) { g.beginPath(); f.parts().forEach((p) => trace(p, true)); g.fill(); }
  };
  const stroke = (parts, color, width, dash = []) => {
    g.strokeStyle = color; g.lineWidth = width * dot; g.setLineDash(dash.map((d) => d * dot));
    g.beginPath(); parts.forEach((p) => trace(p)); g.stroke();
  };
  g.lineJoin = g.lineCap = "round";

  g.fillStyle = c.land; g.fillRect(0, 0, pixels, pixels);
  areas("landcover", c.wood, (f) => f.tag("class") === "wood");
  areas("landuse", c.town, (f) => f.tag("class") === "residential");
  areas("park", c.wood, () => z >= 9);

  if (grid) {
    const inside = grid.side - 2 * PAD, p = (v) => ((v * grid.side - PAD) / inside) * pixels;
    g.beginPath();
    grid.contours(step, PAD / grid.side, (x1, y1, x2, y2) => { g.moveTo(p(x1), p(y1)); g.lineTo(p(x2), p(y2)); });
    g.strokeStyle = c.contour; g.lineWidth = 1.1 * dot; g.setLineDash([]); g.stroke();
  }

  areas("water", c.water, (f) => f.tag("brunnel") !== "tunnel");
  stroke(tile("waterway").filter((f) => f.tag("class") === "river" && f.tag("brunnel") !== "tunnel").flatMap((f) => f.parts()), c.water, z >= 9 ? 2.4 : 1.4);

  // Small roads are thin white lines; motorways are the dashed trails.
  const small = [], middling = [], trails = [];
  const from = { trunk: [7, middling], primary: [8, middling], secondary: [9, small], tertiary: [11, small], minor: [12, small], motorway: [0, trails] };
  for (const f of tile("transportation")) {
    const road = from[f.tag("class")];
    if (f.shape === LINE && road && f.tag("ramp") !== 1 && z >= road[0]) road[1].push(...f.parts());
  }
  stroke(small, c.road, z >= 14 ? 4 : z === 13 ? 2.6 : z >= 11 ? 1.6 : 1);
  stroke(middling, c.road, z >= 14 ? 7.5 : z === 13 ? 5 : z >= 11 ? 3 : z >= 9 ? 2 : 1.2);
  const wide = z >= 14 ? 1.6 : z === 13 ? 1.3 : z >= 9 ? 1 : z >= 7 ? 0.75 : 0.5;
  stroke(trails, c.road, 6 * wide);

  g.lineCap = "butt";
  const border = (level) => tile("boundary").filter((f) => f.tag("maritime") !== 1 && f.tag("admin_level") === level).flatMap((f) => f.parts());
  if (z >= 3) stroke(border(4), c.border, 0.9, [3, 3]);
  stroke(border(2), c.border, 1.5);
  stroke(oneOfEach(join(trails), (7 * wide) / SIDE), c.trail, 2.5 * wide, [8 * wide, 5.5 * wide]);
}

const KINDS = { country: 0, state: 1, province: 1, city: 2, town: 3, village: 4, suburb: 5, quarter: 5, neighbourhood: 5, hamlet: 5 };

/** Names and where they go: { text, kind, rank, x, y }, kind 0 country to 5 suburb. */
function labels(tile, { z, x, y }) {
  const count = 2 ** z, out = [];
  for (const f of tile("place")) {
    const kind = KINDS[f.tag("class")], at = f.shape === POINT ? f.parts()[0] : null;
    // Names near an edge come with both tiles; keep each once.
    if (kind === undefined || !at || at[0] < 0 || at[0] >= 1 || at[1] < 0 || at[1] >= 1) continue;
    const text = f.tag("name:en") || f.tag("name_en") || f.tag("name:latin") || f.tag("name");
    if (text) out.push({ text, kind, rank: f.tag("rank") ?? 99, x: (x + at[0]) / count, y: (y + at[1]) / count });
  }
  return out;
}

/** Joins lines that carry on from each other, so dashes run evenly along a road. */
function join(lines) {
  const start = (p) => p[0] + "," + p[1], end = (p) => p[p.length - 2] + "," + p[p.length - 1];
  const starts = new Map();
  lines.forEach((p, i) => { if (!starts.has(start(p))) starts.set(start(p), []); starts.get(start(p)).push(i); });
  const ends = new Set(lines.map(end)), used = new Set(), out = [];
  // Lines nothing leads into first, then whatever is left (loops).
  const order = lines.map((_, i) => i).sort((a, b) => ends.has(start(lines[a])) - ends.has(start(lines[b])));
  for (const i of order) {
    if (used.has(i)) continue;
    const all = [];
    for (let next = i; next !== undefined; next = starts.get(end(lines[next]))?.find((j) => !used.has(j))) { used.add(next); all.push(...(all.length ? lines[next].slice(2) : lines[next])); }
    out.push(all);
  }
  return out;
}

/** Keeps one line where several run side by side: a motorway is mapped once per direction, and two rows of dashes look solid. */
function oneOfEach(lines, near) {
  const cell = (v) => Math.floor(v / near), at = (x, y) => x * 1000003 + y;
  const taken = new Set(), out = [];
  for (const p of [...lines].sort((a, b) => b.length - a.length)) {
    let run = [], now = 0, last = null;
    const since = new Map(); // for the current line, when it got there
    const flush = () => { if (run.length >= 4) out.push(run); run = []; };
    const visit = (x, y) => {
      const cx = cell(x), cy = cell(y), here = at(cx, cy);
      if (here !== last) { now++; last = here; }
      // A joined line can also come back along itself, down the other side of the road.
      let free = true;
      for (let dy = -1; dy <= 1 && free; dy++) for (let dx = -1; dx <= 1 && free; dx++) { const k = at(cx + dx, cy + dy); if (taken.has(k) || now - (since.get(k) ?? now) >= 6) free = false; }
      if (free) { run.push(x, y); since.set(here, now); } else flush();
    };
    for (let i = 0; i < p.length; i += 2) {
      if (i) {
        const steps = Math.min(2000, Math.floor(Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]) / (near / 2)));
        for (let s = 1; s <= steps; s++) { const t = s / (steps + 1); visit(p[i - 2] + (p[i] - p[i - 2]) * t, p[i - 1] + (p[i + 1] - p[i - 1]) * t); }
      }
      visit(p[i], p[i + 1]);
    }
    flush();
    since.forEach((_, k) => taken.add(k));
  }
  return out;
}
