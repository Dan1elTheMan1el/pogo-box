// Small helpers for building the page. Text always goes in as text, never as markup.

export const $ = (id) => document.getElementById(id);

export function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat(3)) if (c !== null && c !== undefined && c !== false) e.append(c);
  return e;
}

/** A line icon on a 24 × 24 grid; [fill] for solid ones. */
export function icon(d, size = 22, { fill = false, width = 2.4 } = {}) {
  const ns = "http://www.w3.org/2000/svg";
  const s = document.createElementNS(ns, "svg"), p = document.createElementNS(ns, "path");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: size, height: size, "aria-hidden": "true" })) s.setAttribute(k, v);
  for (const [k, v] of Object.entries(fill ? { d, fill: "currentColor" } : { d, fill: "none", stroke: "currentColor", "stroke-width": width, "stroke-linecap": "round", "stroke-linejoin": "round" })) p.setAttribute(k, v);
  s.append(p);
  return s;
}

export const number = new Intl.NumberFormat("en-US");

/** Remembers a choice on this device; pages that can't store things just forget. */
export function store(key, value) { try { localStorage.setItem("pgs-share-" + key, value); } catch { /* private mode */ } }
export function load(key) { try { return localStorage.getItem("pgs-share-" + key); } catch { return null; } }

/**
 * A long list that only keeps the rows in view in the page. [rows]: { h, make } with a height and a function that
 * builds the element.
 */
export class LongList {
  constructor(scroller, onScroll = () => {}) {
    this.scroller = scroller;
    this.box = el("div", { class: "long" });
    this.rows = []; this.tops = [0]; this.live = new Map(); this.onScroll = onScroll;
    let waiting = false;
    scroller.addEventListener("scroll", () => { if (!waiting) { waiting = true; requestAnimationFrame(() => { waiting = false; this.update(); }); } }, { passive: true });
    new ResizeObserver(() => this.update()).observe(scroller);
  }
  get height() { return this.tops[this.rows.length]; }
  set(rows) {
    this.rows = rows;
    this.tops = new Float64Array(rows.length + 1);
    rows.forEach((r, i) => { this.tops[i + 1] = this.tops[i] + r.h; });
    for (const e of this.live.values()) e.remove();
    this.live.clear();
    this.box.style.height = this.height + "px";
    this.update();
  }
  /** The row at [y], counted from the top of the list. */
  at(y) {
    let lo = 0, hi = this.rows.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (this.tops[mid] <= y) lo = mid; else hi = mid - 1; }
    return Math.max(0, lo);
  }
  update() {
    const y = this.scroller.scrollTop, h = this.scroller.clientHeight;
    if (this.rows.length && h) {
      const from = this.at(y - 500), to = this.at(y + h + 700);
      for (const [i, e] of this.live) if (i < from || i > to) { e.remove(); this.live.delete(i); }
      for (let i = from; i <= to; i++) if (!this.live.has(i)) {
        const e = this.rows[i].make();
        e.style.position = "absolute"; e.style.top = this.tops[i] + "px"; e.style.left = e.style.right = "0"; e.style.height = this.rows[i].h + "px";
        this.live.set(i, e);
        this.box.append(e);
      }
    }
    this.onScroll(y, h);
  }
}
