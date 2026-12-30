// Pokémon pictures from the UICONS community set (naming as in the app's assets/UiconsIndex.kt), and where the
// shared collections are.
import { el } from "./dom.js";

/** The app's Worker. It only keeps the data; these pages do the rest. */
export const API = "https://pogoscanner-api.friedmandaniel111.workers.dev";
const CDN = "https://cdn.jsdelivr.net/gh/WatWowMap/wwm-uicons-webp@main";
const RAW = "https://raw.githubusercontent.com/WatWowMap/wwm-uicons-webp/main";
let icons = null;

/** Which pictures exist. Without it, everything gets its plain picture. */
export async function loadIcons() {
  icons = await fetch(`${CDN}/index.json`).then((r) => (r.ok ? r.json() : Promise.reject()))
    .catch(() => fetch(`${RAW}/index.json`).then((r) => (r.ok ? r.json() : null)))
    .catch(() => null);
}
function iconSet(folder) {
  if (!icons) return null;
  let node = icons;
  for (const part of folder.split("/")) node = node?.[part];
  if (!Array.isArray(node)) return null;
  if (!node._set) {
    node._set = new Set(node.map((n) => n.replace(/\.[^.]+$/, "")));
    node._ext = (node.find((n) => n.includes(".")) || ".webp").split(".").pop();
  }
  return node;
}
export function first(folder, ...names) {
  const files = iconSet(folder);
  const hit = files && names.find((n) => files._set.has(n));
  return hit === null || hit === undefined ? null : `${CDN}/${folder}/${hit}.${files._ext}`;
}
/** [p]: a Pokémon as it's shared, where `b` is the ball it was caught in. `max` is only for Gigantamax pictures. */
export function pokemonIcon(p) {
  const files = iconSet("pokemon");
  if (!files) return `${CDN}/pokemon/${p.d}.webp`;
  const opt = (pre, v) => (v > 0 ? [pre + v, ""] : [""]);
  // Gigantamax and Mega pictures only come first in the name; without one it's the plain Pokémon.
  for (const b of opt("_b", p.max)) for (const e of opt("_e", p.e)) for (const f of opt("_f", p.f)) for (const c of opt("_c", p.c)) for (const g of opt("_g", p.g)) for (const a of opt("_a", p.a)) for (const s of p.s ? ["_s", ""] : [""]) {
    const name = `${p.d}${b}${e}${f}${c}${g}${a}${s}`;
    if (files._set.has(name)) return `${CDN}/pokemon/${name}.${files._ext}`;
  }
  return first("pokemon", "0");
}
export function img(src, cls, alt = "") {
  if (!src) return null;
  const i = el("img", { class: cls, src, alt, decoding: "async", draggable: "false" });
  // jsDelivr sometimes refuses big repos: retry the same file from GitHub.
  i.addEventListener("error", () => { if (i.src.startsWith(CDN)) i.src = i.src.replace(CDN, RAW); else i.remove(); });
  return i;
}

// ---- Stickers: a Pokémon's picture with a white die-cut edge, cut off the page by edge.js --------

const cut = new Map(), waiting = new Map(); // address -> finished picture; address -> what's waiting for it
let cutter = null, busy = 0;

/** A Pokémon as a sticker. The edge is part of the picture, as in the app. */
export function sticker(p) {
  const src = pokemonIcon(p);
  if (!src) return null;
  const i = el("img", { class: "sticker", alt: "", decoding: "async", draggable: "false" });
  if (cut.has(src)) i.src = cut.get(src);
  else if (cutter === false) plain(i, src);
  else {
    if (waiting.has(src)) waiting.get(src).push(i); else waiting.set(src, [i]);
    queueMicrotask(next);
  }
  return i;
}

/** Where the edge can't be cut: the bare picture, with one drawn by the style sheet. */
function plain(i, src) {
  i.classList.add("plain");
  i.addEventListener("error", () => { if (i.src.startsWith(CDN)) i.src = i.src.replace(CDN, RAW); else i.remove(); });
  i.src = src;
}
function giveUp() {
  cutter?.terminate?.();
  cutter = false;
  for (const [src, all] of waiting) all.forEach((i) => plain(i, src));
  waiting.clear();
}
function next() {
  if (cutter === null) {
    if (typeof OffscreenCanvas === "undefined" || typeof Worker === "undefined") return giveUp();
    cutter = new Worker(new URL("edge.js", import.meta.url), { type: "module" });
    cutter.onerror = giveUp;
    cutter.onmessage = ({ data: m }) => {
      busy--;
      const all = waiting.get(m.url) || [];
      waiting.delete(m.url);
      if (m.blob) { cut.set(m.url, URL.createObjectURL(m.blob)); all.forEach((i) => { i.src = cut.get(m.url); }); }
      else all.forEach((i) => plain(i, m.url));
      next();
    };
  }
  // What's on screen first, from the top; ones scrolled past before their turn are left for next time.
  const turn = [];
  for (const [src, all] of waiting) {
    if (all.sent) continue;
    const i = all.find((x) => x.isConnected);
    if (!i) { waiting.delete(src); continue; }
    const top = i.getBoundingClientRect().top;
    turn.push([top < -60 || top > innerHeight ? 1e5 + Math.abs(top) : top, src, all]);
  }
  turn.sort((a, b) => a[0] - b[0]);
  for (const [, src, all] of turn.slice(0, Math.max(0, 10 - busy))) {
    all.sent = true; busy++;
    cutter.postMessage({ url: src, from: [src, src.replace(CDN, RAW)] });
  }
}
