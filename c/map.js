// The catch map: the app's own map (mapdraw.js), a bubble per area, and a list that slides up over it with the Pokémon
// from the bubble you tapped or from the part of the map in view. A port of the app's TileMap, CatchMap and CatchMapPane.

import { drawTile, SIDE } from "./mapdraw.js";
import { LongList, el, number } from "./dom.js";

const MIN_ZOOM = 1.5, MAX_ZOOM = 16.5, MAX_Z = 14;
const HEADER = 62;
const TRAIL = "#C8321F", CHOSEN = "#4A2F1B";
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// ---- positions: 0..1 across the world, x going east and y going south ----

const worldSize = (zoom) => 256 * 2 ** zoom;
export function point(lat, lng) {
  const r = (clamp(lat, -85.05, 85.05) * Math.PI) / 180;
  return { x: (lng + 180) / 360, y: (1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 };
}
const latOf = (y) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
/** Width of [km] at a place, as a share of the world. */
const span = (km, y) => km / (40075 * Math.cos((latOf(y) * Math.PI) / 180));

// ---- tiles, shared by every map on the page ----

const tiles = { ready: new Map(), jobs: new Set(), failed: new Map(), maps: new Set(), ask: null, offline: false };
const keyOf = (t) => `${t.z}/${t.x}/${t.y}/${t.dark ? 1 : 0}`;

/** [ask] draws a tile somewhere else (a worker); without it they're drawn here. */
export function useTileWorker(ask) { tiles.ask = ask; }

function want(list) {
  const now = Date.now(), pixels = Math.round(SIDE * clamp(devicePixelRatio || 1, 1, 2));
  for (const t of list) {
    const k = keyOf(t);
    if (tiles.jobs.size >= 6) return;
    if (tiles.ready.get(k)?.whole || tiles.jobs.has(k) || now - (tiles.failed.get(k) || 0) < 8000) continue;
    tiles.jobs.add(k);
    (tiles.ask || drawTile)(t, pixels).then((tile) => {
      tiles.offline = false;
      if (tile.whole) tiles.failed.delete(k); else tiles.failed.set(k, Date.now() + 20000);
      tiles.ready.delete(k); tiles.ready.set(k, tile);
      while (tiles.ready.size > 60) { const old = tiles.ready.keys().next().value; tiles.ready.get(old).image.close?.(); tiles.ready.delete(old); }
    }, () => { tiles.offline = true; tiles.failed.set(k, Date.now()); setTimeout(() => tiles.maps.forEach((m) => m.draw()), 9000); })
      .finally(() => { tiles.jobs.delete(k); tiles.maps.forEach((m) => m.draw()); });
  }
}
const up = (t, by) => { const n = Math.min(by, t.z); return { ...t, z: t.z - n, x: t.x >> n, y: t.y >> n }; };

/** A map you can drag, pinch, scroll and double-click. With [still] it's just a picture. */
export class MapView {
  constructor(host, { still = false, onTap = () => {}, onDraw = () => {}, under = () => {} } = {}) {
    Object.assign(this, { host, still, onTap, onDraw, under, x: 0.5, y: 0.4, zoom: 2, spots: [], left: 0 });
    this.canvas = el("canvas", { class: "map-canvas", "aria-hidden": "true" });
    host.append(this.canvas);
    this.g = this.canvas.getContext("2d");
    this.widths = new Map();
    tiles.maps.add(this);
    this.watch = new ResizeObserver(() => this.draw(true));
    this.watch.observe(host);
    if (!still) this.gestures();
  }
  close() { tiles.maps.delete(this); this.watch.disconnect(); }
  look(at, zoom) { this.x = at.x; this.y = clamp(at.y, 0, 1); this.zoom = clamp(zoom, MIN_ZOOM, MAX_ZOOM); this.draw(); }
  /** Moves by dx, dy and zooms by [factor] around (cx, cy), all from the middle of the map. */
  move(dx, dy, factor = 1, cx = 0, cy = 0) {
    const before = worldSize(this.zoom), next = clamp(this.zoom + Math.log2(factor), MIN_ZOOM, MAX_ZOOM), after = worldSize(next);
    this.x = this.x + cx / before - (cx + dx) / after; this.x -= Math.floor(this.x);
    this.y = clamp(this.y + cy / before - (cy + dy) / after, 0, 1);
    this.zoom = next;
    this.draw();
  }
  place(p) {
    const size = worldSize(this.zoom);
    // The short way round, so places just across the date line stay on screen.
    let dx = p.x - this.x;
    if (dx > 0.5) dx -= 1; else if (dx < -0.5) dx += 1;
    return { x: dx * size + this.w / 2, y: (p.y - this.y) * size + this.h / 2 };
  }
  draw(now = false) {
    if (now) return this.paint();
    if (!this.waiting) { this.waiting = true; requestAnimationFrame(() => { this.waiting = false; this.paint(); }); }
  }
  visible(z, dark) {
    const count = 2 ** z, side = SIDE * 2 ** (this.zoom - 1 - z);
    const left = this.x * count * side - this.w / 2, top = this.y * count * side - this.h / 2, out = [];
    for (let y = Math.max(0, Math.floor(top / side)); y <= Math.min(count - 1, Math.floor((top + this.h) / side)); y++) {
      for (let x = Math.floor(left / side); x <= Math.floor((left + this.w) / side); x++) out.push({ z, x: ((x % count) + count) % count, y, dark, column: x });
    }
    return out;
  }
  paint() {
    this.w = this.host.clientWidth; this.h = this.host.clientHeight;
    if (!this.w || !this.h) return;
    const dpr = clamp(devicePixelRatio || 1, 1, 3), g = this.g, c = this.canvas;
    const pw = Math.round(this.w * dpr), ph = Math.round(this.h * dpr);
    if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; }
    const dark = document.documentElement.dataset.theme === "dark";
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = dark ? "#262B1B" : "#DDE8C4"; g.fillRect(0, 0, pw, ph);
    const z = clamp(Math.floor(this.zoom - 1 + 0.35), 0, MAX_Z), shown = this.visible(z, dark);
    // The middle ones first, then coarse ones to show while zooming and dragging.
    const count = 2 ** z, off = (t) => (t.column + 0.5 - this.x * count) ** 2 + (t.y + 0.5 - this.y * count) ** 2;
    clearTimeout(this.asking);
    this.asking = setTimeout(() => want([...[...shown].sort((a, b) => off(a) - off(b)), ...(z > 1 ? this.visible(z - 2, dark) : [])]), 40);

    const side = SIDE * 2 ** (this.zoom - 1 - z);
    // Both edges rounded the same way as the neighbours', so there are no hairlines between tiles.
    const px = (col) => Math.round((col * side - this.x * count * side + this.w / 2) * dpr), py = (row) => Math.round((row * side - this.y * count * side + this.h / 2) * dpr);
    const names = new Map();
    for (const t of shown) {
      const x = px(t.column), y = py(t.y), w = px(t.column + 1) - x, h = py(t.y + 1) - y;
      for (let n = 0; n <= Math.min(5, z); n++) {
        const tile = tiles.ready.get(keyOf(up(t, n)));
        if (!tile) continue;
        const part = tile.image.width / 2 ** n, mask = 2 ** n - 1;
        g.drawImage(tile.image, (t.x & mask) * part, (t.y & mask) * part, part, part, x, y, w, h);
        for (const l of tile.labels) names.set(l.text + l.x, l);
        break;
      }
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.under(g);
    this.names([...names.values()], dark);
    this.onDraw();
  }
  /** Most important names first; one that would touch another, or has no room beside a bubble, is left out. */
  names(all, dark) {
    const g = this.g, zoom = this.zoom, taken = [];
    const show = [zoom < 6.5, zoom >= 4.5 && zoom <= 7, zoom >= 4, zoom >= 7.5, zoom >= 10.5, zoom >= 12.5];
    const style = ["900 16px", "700 14px", "800 15px", "700 14px", "700 13px", "700 13px"];
    const order = (l) => (l.kind === 1 ? 2 : Math.min(l.kind, 3));
    const circles = this.spots.map((s) => ({ ...this.place(s), r: s.r + 2 })).filter((c) => c.x > -120 && c.y > -120 && c.x < this.w + 120 && c.y < this.h + 120);
    g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round"; g.lineWidth = 3; g.setLineDash([]);
    for (const l of all.filter((l) => show[l.kind]).sort((a, b) => order(a) - order(b) || a.rank - b.rank || (a.text < b.text ? -1 : 1))) {
      const at = this.place(l);
      if (at.x < -100 || at.y < -40 || at.x > this.w + 100 || at.y > this.h + 40) continue;
      g.font = `${style[l.kind]} Overpass, system-ui, sans-serif`;
      const id = l.kind + l.text;
      let tw = this.widths.get(id);
      if (tw === undefined) { if (this.widths.size > 1500) this.widths.clear(); this.widths.set(id, tw = g.measureText(l.text).width); }
      const th = 18, half = tw / 2;
      const hit = (y) => circles.find((c) => { const dx = c.x - clamp(c.x, at.x - half, at.x + half), dy = c.y - clamp(c.y, y - th / 2 + 3, y + th / 2 - 3); return dx * dx + dy * dy < c.r * c.r; });
      const cover = hit(at.y);
      // A city's own bubble usually sits right on its name: put the name just below or above.
      const y = cover ? [cover.y + cover.r + th / 2 - 2, cover.y - cover.r - th / 2 + 2].find((v) => !hit(v)) : at.y;
      if (y === undefined || taken.some((b) => Math.abs(b.x - at.x) < b.half + half + 6 && Math.abs(b.y - y) < th + 6)) continue;
      taken.push({ x: at.x, y, half });
      g.strokeStyle = dark ? "#1B1E12" : "#F1F5E2"; g.strokeText(l.text, at.x, y);
      g.fillStyle = dark ? "#E9DDC8" : "#4A2F1B"; g.fillText(l.text, at.x, y);
    }
  }
  gestures() {
    // On the whole map rather than its canvas, so a drag or pinch can start on a bubble too.
    const c = this.host, held = new Map();
    let start = null, moved = false;
    const local = (e) => { const b = c.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
    const middle = () => { const p = [...held.values()]; return p.length < 2 ? { ...p[0], d: 0 } : { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2, d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) }; };
    const button = (e) => e.target.closest(".zoom, .credit");
    c.addEventListener("pointerdown", (e) => { if (button(e) || e.button) return; held.set(e.pointerId, local(e)); moved = held.size > 1; start = middle(); });
    c.addEventListener("pointermove", (e) => {
      if (!held.has(e.pointerId)) return;
      held.set(e.pointerId, local(e));
      const m = middle();
      if (!moved && Math.hypot(m.x - start.x, m.y - start.y) < 6) return;
      // Only once it's a drag, or a tap on a bubble would never reach it.
      moved = true;
      if (!c.hasPointerCapture(e.pointerId)) c.setPointerCapture(e.pointerId);
      this.move(m.x - start.x, m.y - start.y, start.d && m.d ? m.d / start.d : 1, start.x - this.w / 2, start.y - this.h / 2);
      start = m;
    });
    const lift = (e) => { if (!held.delete(e.pointerId)) return; if (held.size) start = middle(); else if (!moved && e.type === "pointerup" && e.target === this.canvas) this.onTap(); };
    c.addEventListener("pointerup", lift); c.addEventListener("pointercancel", lift);
    c.addEventListener("pointerleave", (e) => { if (!c.hasPointerCapture(e.pointerId)) held.delete(e.pointerId); });
    // Letting go of a drag over a bubble isn't a tap on it.
    c.addEventListener("click", (e) => { if (moved && !button(e)) e.stopPropagation(); }, true);
    c.addEventListener("dblclick", (e) => { if (button(e)) return; const p = local(e); this.move(0, 0, 2, p.x - this.w / 2, p.y - this.h / 2); });
    c.addEventListener("wheel", (e) => { e.preventDefault(); const p = local(e); this.move(0, 0, 2 ** clamp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0022) * (e.ctrlKey ? 4 : 1), -1, 1), p.x - this.w / 2, p.y - this.h / 2); }, { passive: false });
  }
}

/** Everyone whose data the map is drawn from. */
export function credit(openSources) {
  return el("button", { class: "credit", type: "button", onclick: openSources, text: "© OpenStreetMap, OpenFreeMap" });
}

// ---- where the shown Pokémon were caught ----

function buildPlaces(items, data) {
  const by = new Map();
  let unplaced = 0;
  for (const p of items) if (p.l === undefined) unplaced++; else if (by.has(p.l)) by.get(p.l).push(p); else by.set(p.l, [p]);
  const places = [...by].map(([l, list]) => { const [lat, lng, km] = data.places[l]; return { ...point(lat, lng), km, items: list, id: l }; });
  return { places: places.sort((a, b) => b.items.length - a.items.length), unplaced };
}

/** Bubbles for a zoom level: places closer than 58 dots join the bigger one next to them. */
function clusters(places, zoom) {
  const limit = 58 / worldSize(zoom), squares = new Map(), out = [];
  for (const p of places) {
    const sx = Math.floor(p.x / limit), sy = Math.floor(p.y / limit);
    let near = null;
    for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1 && !near; dx++) near = squares.get(`${sx + dx},${sy + dy}`)?.find((c) => Math.hypot(c.x - p.x, c.y - p.y) < limit) || null;
    if (near) { near.places.push(p); near.count += p.items.length; continue; }
    const c = { x: p.x, y: p.y, places: [p], count: p.items.length };
    out.push(c);
    const k = `${sx},${sy}`;
    if (squares.has(k)) squares.get(k).push(c); else squares.set(k, [c]);
  }
  for (const c of out) c.size = clamp(30 + 13 * Math.log10(c.count + 1), 34, 82);
  return out;
}

/** The Collection's map page. [row] builds one line of the list; [camera] is where the map was left last time. */
export class CatchPane {
  constructor(host, { data, row, rowHeight, openSources, camera }) {
    Object.assign(this, { host, data, row, rowHeight, camera, chosen: null, at: "peek", live: new Map() });
    this.mapBox = el("div", { class: "map" });
    this.map = new MapView(this.mapBox, { onTap: () => this.choose(null), onDraw: () => this.placed(), under: (g) => this.areas(g) });
    this.bubbles = el("div", { class: "bubbles" });
    const zoom = (mark, label, f) => el("button", { type: "button", class: "zoom", "aria-label": label, text: mark, onclick: () => this.map.move(0, 0, f, 0, -this.hidden() / 2) });
    this.mapBox.append(this.bubbles, credit(openSources), el("div", { class: "zooms" }, zoom("+", "Zoom in", 2), zoom("−", "Zoom out", 0.5)));
    this.title = el("strong"); this.sub = el("span");
    this.all = el("button", { type: "button", class: "soft", text: "Show all", hidden: true, onclick: (e) => { e.stopPropagation(); this.choose(null); } });
    this.head = el("div", { class: "sheet-head", role: "button", tabindex: "0", "aria-label": "Show or hide the list" }, el("i"), el("div", {}, el("div", { class: "grow" }, this.title, this.sub), this.all));
    this.scroller = el("div", { class: "scroller" });
    this.list = new LongList(this.scroller);
    this.scroller.append(this.list.box);
    this.sheet = el("div", { class: "map-sheet" }, this.head, this.scroller);
    this.empty = el("div", { class: "empty", hidden: true }, el("h2", { text: "Nothing to put on the map" }), el("p", { text: "The game kept no catch location for these." }));
    host.append(this.mapBox, this.sheet, this.empty);
    this.drag();
    this.watch = new ResizeObserver(() => this.slide(this.at, false));
    this.watch.observe(host);
  }
  close() { this.watch.disconnect(); this.map.close(); }
  /** Beside the map instead of over it. */
  get side() { return this.host.clientWidth >= 860; }

  set(items) {
    this.items = items;
    Object.assign(this, buildPlaces(items, this.data));
    this.empty.hidden = this.places.length > 0; this.mapBox.hidden = this.sheet.hidden = !this.places.length;
    if (!this.places.length) return;
    if (!this.camera) {
      // First time: over the area with the most catches.
      const c = clusters(this.places, 6.5).sort((a, b) => b.count - a.count)[0], mean = (k) => c.places.reduce((s, p) => s + p[k] * p.items.length, 0) / c.count;
      this.camera = { x: mean("x"), y: mean("y"), zoom: 8.7 };
    }
    this.step = null;
    this.chosen = null;
    this.slide(this.at, false);
    this.map.look(this.camera, this.camera.zoom);
    this.showList(true);
  }

  /** Runs after every drawing: the bubbles follow the map. */
  placed() {
    if (!this.places?.length) return;
    this.camera = { x: this.map.x, y: this.map.y, zoom: this.map.zoom };
    // Half steps, so bubbles don't regroup on every frame of a pinch.
    const step = Math.floor(this.map.zoom * 2) / 2;
    if (step !== this.step) {
      this.step = step;
      this.groups = clusters(this.places, step);
      this.map.spots = this.groups.map((c) => ({ x: c.x, y: c.y, r: c.size / 2 }));
      this.live.forEach((b) => b.remove()); this.live.clear();
      this.map.draw();
      // An open bubble can split or grow, and its list with it.
      if (this.chosen !== null) queueMicrotask(() => this.showList());
    }
    const open = this.open();
    for (const c of this.groups) {
      const p = this.map.place(c), seen = p.x > -60 && p.y > -60 && p.x < this.map.w + 60 && p.y < this.map.h + 60;
      let b = this.live.get(c);
      if (!seen) { if (b) { b.remove(); this.live.delete(c); } continue; }
      if (!b) {
        b = el("button", { type: "button", class: "bubble", "aria-label": `${number.format(c.count)} caught in this area`, text: c.count < 10000 ? number.format(c.count) : `${Math.floor(c.count / 1000)}k`, onclick: () => this.choose(c) });
        b.style.width = b.style.height = c.size + "px"; b.style.fontSize = (c.size > 58 ? 17 : 14) + "px"; b.style.borderWidth = (c.size > 50 ? 5 : 4) + "px";
        this.live.set(c, b); this.bubbles.append(b);
      }
      b.style.transform = `translate(${p.x - c.size / 2}px, ${p.y - c.size / 2}px)`;
      b.classList.toggle("on", c === open); b.setAttribute("aria-pressed", String(c === open));
    }
    if (!open) { clearTimeout(this.settling); this.settling = setTimeout(() => this.showList(), 120); }
  }
  /** Up close, how wide a bubble's area really is, where the exact spot isn't known. */
  areas(g) {
    if (this.map.zoom < 10 || !this.groups) return;
    const { w, h } = this.map, world = worldSize(this.map.zoom);
    for (const c of this.groups) {
      const p = c.places.find((q) => q.km >= 1);
      if (!p) continue;
      const at = this.map.place(p), r = (span(p.km, p.y) * world) / 2;
      if (at.x < -r || at.y < -r || at.x > w + r || at.y > h + r || r > 4 * h) continue;
      g.beginPath(); g.arc(at.x, at.y, r, 0, 7);
      g.fillStyle = TRAIL + "12"; g.fill();
      g.strokeStyle = TRAIL + "99"; g.lineWidth = 2; g.setLineDash([8, 6]); g.stroke(); g.setLineDash([]);
    }
  }

  open() { return this.chosen === null ? null : this.groups?.find((c) => c.places.some((p) => p.id === this.chosen)) || null; }
  choose(c) {
    const same = c && c === this.open();
    this.chosen = !c || same ? null : c.places[0].id;
    if (this.chosen !== null) {
      if (this.at === "peek") this.slide("half");
      // Bring it out from under the list.
      if (!this.side) { const y = this.map.place(c).y, lowest = this.host.clientHeight * 0.48 - c.size / 2 - 16; if (y > lowest) this.map.move(0, lowest - y); }
    }
    this.map.draw();
    this.showList(true);
  }
  showList(top = false) {
    if (!this.map.w) return;
    const open = this.open(), { x, y, w, h } = this.map, world = worldSize(this.map.zoom), low = h / 2 - this.hidden();
    const places = open?.places || this.places.filter((p) => { const d = Math.abs(p.x - x); return Math.min(d, 1 - d) * world <= w / 2 && (p.y - y) * world >= -h / 2 && (p.y - y) * world <= low; });
    const ids = new Set(places.map((p) => p.id));
    const here = this.items.filter((p) => p.l !== undefined && ids.has(p.l));
    const key = [...ids].join() + here.length;
    const exact = places.reduce((n, p) => n + (p.km < 0.5 ? p.items.length : 0), 0);
    this.title.textContent = `${number.format(here.length)} ${open ? "caught here" : "on this map"}`;
    this.sub.textContent = !here.length ? "" : exact === 0 ? "Approximate spots" : exact === here.length ? "Exact spots" : `${number.format(exact)} exact, ${number.format(here.length - exact)} approximate`;
    this.all.hidden = !open;
    if (key === this.shown && !top) return;
    this.shown = key;
    this.here = here;
    const rows = here.map((p) => ({ h: this.rowHeight, make: () => this.row(p, here) }));
    if (this.unplaced) rows.push({ h: 64, make: () => el("p", { class: "note", text: `${number.format(this.unplaced)} aren't on the map: the game kept no location for them.` }) });
    this.scroller.scrollTop = 0;
    this.list.set(rows);
  }

  // ---- the sliding list ----

  tops() { const h = this.host.clientHeight; return { peek: h - HEADER, half: h * 0.48, full: 10 }; }
  /** How much of the map the list covers. A full-height list counts as half, so opening it doesn't empty it. */
  hidden() { if (this.side) return 0; const h = this.host.clientHeight; return this.at === "peek" ? HEADER : h * 0.52; }
  slide(to, smooth = true) {
    this.at = to;
    const top = this.side ? 0 : this.tops()[to];
    this.sheet.classList.toggle("still", !smooth);
    this.sheet.style.transform = this.side ? "" : `translateY(${top}px)`;
    // The part of the list below the screen's edge is made up with room at the end.
    this.scroller.style.paddingBottom = this.side ? "16px" : `${(to === "peek" ? this.tops().half : top) + 16}px`;
    this.host.dataset.list = to;
    this.map.draw();
  }
  drag() {
    let from = null, top = 0, moved = false, speed = 0, last = null;
    const begin = (y) => { from = y; top = this.tops()[this.at]; moved = false; last = { y, t: performance.now() }; speed = 0; };
    const to = (y) => {
      if (Math.abs(y - from) > 5) moved = true;
      const now = performance.now();
      if (now > last.t) { speed = 0.6 * speed + 0.4 * ((y - last.y) / (now - last.t)); last = { y, t: now }; }
      const t = this.tops();
      this.sheet.classList.add("still");
      this.pulled = clamp(top + y - from, t.full, t.peek);
      this.sheet.style.transform = `translateY(${this.pulled}px)`;
    };
    const end = () => {
      if (from === null) return;
      from = null;
      if (!moved) return;
      const t = this.tops(), names = ["full", "half", "peek"];
      const i = names.reduce((b, n, k) => (Math.abs(t[n] - this.pulled) < Math.abs(t[names[b]] - this.pulled) ? k : b), 0);
      // A flick goes to the next stop that way.
      let to = names[i];
      if (speed > 0.45) to = names.find((n) => t[n] > this.pulled) || "peek";
      else if (speed < -0.45) to = names.findLast((n) => t[n] < this.pulled) || "full";
      this.slide(to);
      this.showList();
    };
    const h = this.head;
    const toggle = () => { if (!this.side) { this.slide(this.at === "peek" ? "half" : "peek"); this.showList(); } };
    h.addEventListener("pointerdown", (e) => { if (this.side || e.target === this.all) return; h.setPointerCapture(e.pointerId); begin(e.clientY); });
    h.addEventListener("pointermove", (e) => { if (from !== null) to(e.clientY); });
    h.addEventListener("pointerup", () => { const tap = from !== null && !moved; end(); if (tap) toggle(); });
    h.addEventListener("pointercancel", end);
    h.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
    // Pulling the list down from its top pulls the whole sheet down.
    const s = this.scroller;
    let touch = null;
    s.addEventListener("touchstart", (e) => { touch = this.side || s.scrollTop > 0 ? null : e.touches[0].clientY; }, { passive: true });
    s.addEventListener("touchmove", (e) => {
      if (touch === null) return;
      const y = e.touches[0].clientY;
      if (from === null) { if (y < touch - 3) { touch = null; return; } if (y < touch + 6) return; begin(touch); }
      e.preventDefault(); to(Math.max(y, touch));
    }, { passive: false });
    s.addEventListener("touchend", () => { touch = null; end(); }); s.addEventListener("touchcancel", () => { touch = null; end(); });
  }
}

/** A still map of one place, for the details page. */
export function placeMap([lat, lng, km], openSources) {
  const box = el("div", { class: "map place" });
  const at = point(lat, lng), exact = km < 0.5;
  const zoom = exact ? 12.5 : 10.2;
  const map = new MapView(box, { still: true });
  const size = exact ? 24 : clamp(span(km, at.y) * worldSize(zoom), 40, 150);
  const dot = el("i", { class: exact ? "dot" : "dot area" });
  dot.style.width = dot.style.height = size + "px";
  box.append(dot, credit(openSources));
  map.look(at, zoom);
  box.close = () => map.close();
  return box;
}
