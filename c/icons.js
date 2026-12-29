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
export function pokemonIcon(p) {
  const files = iconSet("pokemon");
  if (!files) return `${CDN}/pokemon/${p.d}.webp`;
  const opt = (pre, v) => (v > 0 ? [pre + v, ""] : [""]);
  for (const f of opt("_f", p.f)) for (const c of opt("_c", p.c)) for (const g of opt("_g", p.g)) for (const a of opt("_a", p.a)) for (const s of p.s ? ["_s", ""] : [""]) {
    const name = `${p.d}${f}${c}${g}${a}${s}`;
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
