// The shared collection's page, /c/?id=<id>. Loads the data from the app's Worker (format: app core/CollectionShare.kt) and shows it like the
// app's Collection: stickers, a list or a map, sorting with headings, filters, the game's search strings, details you
// can swipe through, and picking several to copy. The map is only there when catch locations were shared.
// Everything user-written (title, nicknames, tags) goes in as text.

import { API, first, img, loadIcons, sticker } from "./icons.js";
import { $, LongList, el, icon, load, number, store } from "./dom.js";
import { matcher, searchContext } from "./search.js";
import { GAME_LIMIT, selectionSearch } from "./selection.js";

const shareId = new URLSearchParams(location.search).get("id") || "";

const state = {
  data: null, ctx: null, ranks: null, evolutions: true, sorted: null, shown: [], sections: [], columns: 5,
  query: "", sort: "recent", desc: true, view: "small", filters: new Set(), types: new Set(), cp: null, iv: null,
  picks: new Set(), detail: null, camera: null,
};
let list, pane = null, mapCode = null;

const has = (field) => state.data.fields.includes(field);
const dateFmt = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });
const date = (ms) => dateFmt.format(new Date(ms));

// ---- Pictures ------------------------------------------------------------------------------

const typeIcon = (t) => img(first("type", String(t), "0"), "", state.data.types[t] || "");

const MARKS = [
  { key: "shiny", label: "Shiny", test: (p) => !!p.s },
  { key: "dynamax", label: "Dynamax", needs: "max", test: (p) => !!p.mx && p.mx !== 2 },
  { key: "gigantamax", label: "Gigantamax", needs: "max", test: (p) => p.mx === 2 },
  { key: "shadow", label: "Shadow", test: (p) => p.a === 1 },
  { key: "purified", label: "Purified", test: (p) => p.a === 2 },
  { key: "lucky", label: "Lucky", test: (p) => !!p.lk },
  { key: "favorite", label: "Favorite", test: (p) => !!p.fv },
  { key: "buddy", label: "Best Buddy", test: (p) => !!p.bb },
];
const mark = (m, cls = "") => el("img", { class: cls, src: `marks/${m.key}.svg`, alt: "", draggable: "false" });
const marksOf = (p) => MARKS.filter((m) => m.test(p));

/** Sticker, then marks on top: shiny and Max in the top corners, the rest along the bottom. */
function art(p, withMarks = 0) {
  const box = el("div", { class: "art" });
  if (p.bg) box.append(img(first("background", String(p.bg)), "bg") || "");
  box.append(sticker(p) || "");
  if (withMarks) {
    const at = (key, side, n, edge) => { const i = mark({ key }, "mark"); i.style[side] = `${withMarks + n * 13}px`; i.style[edge] = "0"; box.append(i); };
    if (p.s) at("shiny", "left", 0, "top");
    if (p.mx) at(p.mx === 2 ? "gigantamax" : "dynamax", "right", 0, "top");
    let left = 0;
    if (p.a === 1) at("shadow", "left", left++, "bottom");
    if (p.a === 2) at("purified", "left", left++, "bottom");
    if (p.lk) at("lucky", "left", left++, "bottom");
    if (p.bb) at("buddy", "right", 0, "bottom");
    if (p.fv) at("favorite", "right", p.bb ? 1 : 0, "bottom");
  }
  return box;
}

// ---- Pokémon facts -------------------------------------------------------------------------

const speciesName = (p) => state.data.species[p.d] || `#${p.d}`;
const nameOf = (p) => p.n?.trim() || speciesName(p);
const ivSum = (p) => (p.iv ? p.iv[0] + p.iv[1] + p.iv[2] : -1);
const ivPct = (p) => Math.round((ivSum(p) * 100) / 45);
const ivClass = (p) => "iv" + (ivSum(p) === 45 ? " full" : (ivSum(p) * 100) / 45 >= 80 ? " good" : "");
const gender = (p) => (p.g === 1 ? el("span", { class: "male", text: "♂" }) : p.g === 2 ? el("span", { class: "female", text: "♀" }) : null);
const level = (lv) => String(Math.round(lv * 10) / 10);
const recent = (p) => (p.tr > 1 ? p.tr : p.dt || 0);
const SIZE = { 1: "XXS", 2: "XS", 4: "XL", 5: "XXL" };
const MAX_MOVE = { 1: "Max Attack", 2: "Max Guard", 3: "Max Spirit" };
const MEGA_LEVEL = { 1: "Base", 2: "High", 3: "Max" };
const LEAGUE = { GL: ["Great League", "#3D8BFF"], UL: ["Ultra League", "#E0B21E"], ML: ["Master League", "#8E5BD8"] };
const REGIONS = [[1, "Kanto"], [152, "Johto"], [252, "Hoenn"], [387, "Sinnoh"], [494, "Unova"], [650, "Kalos"], [722, "Alola"], [810, "Galar"], [899, "Hisui"], [906, "Paldea"]];
const monthFmt = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" });

/** One of the PvP sorts. Ranks come from the shared IVs, so nothing more had to be shared. */
const league = (key, label, cap) => ({
  key, label, short: label.split(" ")[0], cap, detail: cap ? `CP ${number.format(cap)}` : "No CP limit", needs: () => has("iv"), pvp: true,
  value: (p) => (state.ranks[p.i] ? `#${state.ranks[p.i][0]}` : "–"), sign: (p) => (state.ranks[p.i] ? `Rank ${state.ranks[p.i][0]}` : "Not eligible"),
  long: (p) => { const r = state.ranks[p.i]; return r ? `Rank ${r[0]}${r[2] ? ` as ${r[2]}` : ""}, ${r[1].toFixed(1)}%` : "Not eligible"; },
  band: (p) => {
    const r = state.ranks[p.i]?.[0];
    return !r ? "Not eligible" : r <= 10 ? "Rank 1 to 10" : r <= 50 ? "Rank 11 to 50" : r <= 100 ? "Rank 51 to 100" : r <= 500 ? "Rank 101 to 500" : r <= 1000 ? "Rank 501 to 1,000" : r <= 2000 ? "Rank 1,001 to 2,000" : "Rank 2,001 and up";
  },
});
const letter = (p) => /^\p{L}/u.test(nameOf(p));

/**
 * [band]: the heading a Pokémon goes under. [value]: what a tile shows instead of CP; [long]: what a list shows.
 * [sign]: beside a dragged marker. [named]: small stickers say who it is. [order]: what high and low mean here.
 */
const SORTS = [
  { key: "recent", label: "Recent", named: true, order: ["newest first", "oldest first"], needs: () => has("caught") || has("trade"), cmp: (a, b) => recent(a) - recent(b), band: (p) => (recent(p) ? monthFmt.format(new Date(recent(p))) : "No date"), sign: (p) => (recent(p) ? date(recent(p)) : "No date") },
  { key: "cp", label: "CP", cmp: (a, b) => a.cp - b.cp, sign: (p) => `CP ${number.format(p.cp)}`,
    band: (p) => { const n = Math.floor(p.cp / 500) * 500; return n >= 4000 ? "CP 4,000 and up" : n === 0 ? "CP under 500" : `CP ${number.format(n)} to ${number.format(n + 499)}`; } },
  { key: "iv", label: "IV", needs: () => has("iv"), cmp: (a, b) => ivSum(a) - ivSum(b) || a.iv[0] - b.iv[0], value: (p) => `${ivPct(p)}%`, sign: (p) => `${ivPct(p)}% IV`,
    band: (p) => { const n = Math.floor((ivSum(p) * 10) / 45); return n >= 10 ? "100% IV" : `${n * 10} to ${n * 10 + 9}% IV`; } },
  { key: "dex", label: "Dex", up: true, cmp: (a, b) => a.d - b.d || (a.f || 0) - (b.f || 0) || b.cp - a.cp, band: (p) => REGIONS.findLast((r) => p.d >= r[0])[1], sign: (p) => `#${p.d} ${speciesName(p)}` },
  // Names that start with a number or a symbol together, before A.
  { key: "name", label: "Name", named: true, up: true, order: ["Z to A", "A to Z"], sign: nameOf, band: (p) => (letter(p) ? [...nameOf(p)][0].toUpperCase() : "0-9 and symbols"),
    cmp: (a, b) => { const x = nameOf(a).toLowerCase(), y = nameOf(b).toLowerCase(); return letter(a) - letter(b) || (x < y ? -1 : x > y ? 1 : b.cp - a.cp); } },
  { key: "level", label: "Level", cmp: (a, b) => a.lv - b.lv || a.cp - b.cp, value: (p) => `Lv ${level(p.lv)}`, sign: (p) => `Level ${level(p.lv)}`,
    band: (p) => { const i = Math.floor(p.lv / 5); return i >= 10 ? "Level 50 and up" : `Level ${i === 0 ? 1 : i * 5} to ${i * 5 + 4}.5`; } },
  { key: "showcase", label: "Showcase score", short: "Showcase", needs: () => has("size"), cmp: (a, b) => (a.sc ?? -1) - (b.sc ?? -1) || a.cp - b.cp, value: (p) => (p.sc !== undefined ? `${p.sc} pts` : "No score"), long: (p) => (p.sc !== undefined ? `${p.sc} pts` : "No score"),
    band: (p) => { if (p.sc === undefined) return "No score"; const n = Math.max(0, Math.floor(p.sc / 100)) * 100; return `${n} to ${n + 99} points`; } },
];
SORTS.push(league("little", "Little Cup", 500), league("great", "Great League", 1500), league("ultra", "Ultra League", 2500), league("master", "Master League", null));
const MENU = [["recent", "name", "dex", "cp", "iv", "level"], ["little", "great", "ultra", "master"], ["showcase"]];
const sortNow = () => SORTS.find((s) => s.key === state.sort);
const orderText = () => (sortNow().pvp ? ["best rank first", "worst rank first"] : sortNow().order || ["high to low", "low to high"])[state.desc ? 0 : 1];

const FILTERS = [
  ...MARKS.map((m) => ({ ...m, mark: m })),
  { key: "hundo", label: "100% IV", needs: "iv", test: (p) => ivSum(p) === 45 },
  { key: "nundo", label: "0% IV", needs: "iv", test: (p) => ivSum(p) === 0 },
  { key: "background", label: "Background", needs: "bg", test: (p) => !!p.bg },
  { key: "traded", label: "Traded", needs: "trade", test: (p) => !!p.tr },
];
const FILTER_ORDER = ["shiny", "shadow", "dynamax", "gigantamax", "lucky", "purified", "favorite", "buddy", "hundo", "nundo", "background", "traded"];
const QUICK = ["shiny", "dynamax", "shadow", "lucky", "favorite"];
const filterOf = (key) => FILTERS.find((f) => f.key === key);
const offered = (key) => { const f = filterOf(key); return !f.needs || has(f.needs); };

const square = (n) => { const gap = 3, size = (18 - gap * (n - 1)) / n, at = (i) => 3 + i * (size + gap); let d = ""; for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) d += `M${at(c)} ${at(r)}h${size}v${size}h-${size}z`; return d; };
const VIEWS = [
  { key: "small", label: "Small stickers", glyph: () => icon(square(3), 22, { fill: true }) },
  { key: "large", label: "Large stickers", glyph: () => icon(square(2), 22, { fill: true }) },
  { key: "list", label: "List", glyph: () => icon("M3 5.500h2.500M9 5.500h12M3 12h2.500M9 12h12M3 18.500h2.500M9 18.500h12", 22, { width: 3 }) },
  { key: "map", label: "Map", glyph: () => icon("M3 5.500L9 3L15 6L21 3.500V18.500L15 21L9 18L3 20.500ZM9 3V18M15 6V21", 22) },
];

// ---- Startup -------------------------------------------------------------------------------

async function start() {
  if (!/^[a-km-zA-HJ-NP-Z2-9]{10}$/.test(shareId)) return fail("Link not found", "This doesn't look like a shared collection link.");
  const icons = loadIcons();
  let data;
  try {
    const r = await fetch(`${API}/v1/share/${shareId}/data`);
    if (r.status === 404) return fail("Collection not found", "This link was deleted, or it was never shared.");
    if (!r.ok) throw new Error(String(r.status));
    data = await r.json();
  } catch {
    return fail("Couldn't load this collection", "Check your connection and reload the page.");
  }
  if (!data || data.v !== 1 || !Array.isArray(data.p)) return fail("Can't show this collection", "It was shared by a newer version of the app.");
  state.data = data;
  state.ctx = searchContext(data);
  data.p.forEach((p, i) => { p.i = i; });
  await icons;

  document.title = data.title;
  $("title").textContent = data.title;
  $("subtitle").textContent = `Shared ${date(data.updated)}`;

  const sorts = SORTS.filter((s) => !s.needs || s.needs());
  state.sort = sorts.some((s) => s.key === load("sort")) ? load("sort") : sorts[0].key;
  state.desc = load("desc") !== "0";
  state.evolutions = load("evolutions") !== "0";
  // The map only when the owner shared where things were caught.
  const views = VIEWS.filter((v) => v.key !== "map" || (has("loc") && data.places?.length));
  const before = { grid: "large" }[load("view")] || load("view");
  state.view = views.some((v) => v.key === before) ? before : "small";
  for (const v of views) $("views").append(el("button", { type: "button", role: "radio", "data-view": v.key, "aria-label": v.label, title: v.label, onclick: () => { state.view = v.key; store("view", v.key); layout(true); } }, v.glyph()));

  list = new LongList($("scroller"), follow);
  $("scroller").append(list.box);
  setupSearch(); setupTiles($("scroller")); setupRail(); setupPanel(); setupPicking();
  $("sort").addEventListener("click", () => sortMenu(sorts));
  $("order").addEventListener("click", () => { state.desc = !state.desc; store("desc", state.desc ? "1" : "0"); refresh(); });
  $("more").addEventListener("click", () => {
    const dark = document.documentElement.dataset.theme === "dark";
    menu($("more"), [
      { label: "Select several", act: () => choosing(true) }, { label: "Search help", act: help },
      { label: dark ? "Light look" : "Dark look", act: () => { document.documentElement.dataset.theme = dark ? "light" : "dark"; store("look", dark ? "light" : "dark"); pane?.map.draw(); } },
      { label: "Collection hall", act: () => { location.href = "../hall/"; } }, { label: "About this page", act: about },
    ]);
  });
  $("filters").addEventListener("click", filterPanel);
  $("clearAll").addEventListener("click", clearAll);
  let width = innerWidth;
  addEventListener("resize", () => { if (innerWidth !== width) { width = innerWidth; if (state.view !== "map" && columnsFor(state.view) !== state.columns) layout(true); } });

  $("find").hidden = $("tools").hidden = false;
  refresh();
}

function fail(title, message) {
  document.title = $("title").textContent = title;
  $("subtitle").textContent = "";
  $("emptyText").textContent = message;
}

// ---- Search, filters, sorting --------------------------------------------------------------

function setupSearch() {
  const q = $("q");
  let timer = 0;
  const go = () => { state.query = q.value; $("clearSearch").hidden = !q.value; refresh(); };
  q.addEventListener("input", () => { clearTimeout(timer); $("clearSearch").hidden = !q.value; timer = setTimeout(go, 120); });
  q.addEventListener("keydown", (e) => { if (e.key === "Enter") { clearTimeout(timer); go(); q.blur(); } });
  $("clearSearch").addEventListener("click", () => { q.value = ""; go(); q.focus(); });
}
const active = () => state.filters.size + (state.types.size ? 1 : 0) + (state.cp ? 1 : 0) + (state.iv ? 1 : 0);
function clearAll() {
  state.filters.clear(); state.types.clear(); state.cp = state.iv = null; state.query = $("q").value = "";
  $("clearSearch").hidden = true;
  refresh();
}
function toggle(set, x) { if (set.has(x)) set.delete(x); else set.add(x); }

function chips() {
  const counts = (state.counts ??= Object.fromEntries(FILTERS.map((f) => [f.key, state.data.p.filter(f.test).length])));
  // Anything else that's on shows here too, so no filter is ever on out of sight.
  const keys = [...[...state.filters].filter((k) => !QUICK.includes(k)), ...QUICK.filter(offered)];
  $("chips").replaceChildren(...keys.map((k) => {
    const f = filterOf(k);
    return el("button", { type: "button", class: "chip", "aria-pressed": String(state.filters.has(k)), "aria-label": `${f.label}, ${counts[k]}`, title: f.label, onclick: () => { toggle(state.filters, k); refresh(); } },
      f.mark ? mark(f.mark) : el("span", { text: f.label }), el("b", { text: number.format(counts[k]) }));
  }));
  $("filterCount").hidden = !active();
  $("filterCount").textContent = active();
  $("filters").setAttribute("aria-label", active() ? `Filters, ${active()} on` : "Filters");
}

function refresh() {
  const sort = sortNow();
  chips();
  $("sort").textContent = sort.short || sort.label;
  $("sort").setAttribute("aria-label", `Sort by ${sort.label}`);
  $("order").replaceChildren(icon(state.desc ? "M12 3V21M5 14L12 21L19 14" : "M12 21V3M5 10L12 3L19 10", 14, { width: 4.5 }));
  $("order").setAttribute("aria-label", `Order: ${orderText()}`);
  if (sort.pvp) {
    const wanted = ranks(sort);
    // What's showing stays until the ranks are there.
    if (!wanted.list) { say("Working out ranks…"); return; }
    state.ranks = wanted.list;
  }
  state.sorted = sort;
  let fits;
  try { fits = matcher(state.query, state.ctx); } catch { fits = () => false; }
  const filters = [...state.filters].map(filterOf), { cp, iv, types } = state;
  const found = state.data.p.filter((p) => filters.every((f) => f.test(p)) && (!cp || (p.cp >= cp[0] && p.cp <= cp[1])) && (!iv || (ivPct(p) >= iv[0] && ivPct(p) <= iv[1])) &&
    (!types.size || (p.t || []).some((t) => types.has(t))) && fits(p));
  if (sort.pvp) {
    // The ones that can't take part come last either way round.
    const rank = (p) => state.ranks[p.i][0], inside = found.filter((p) => state.ranks[p.i]), outside = found.filter((p) => !state.ranks[p.i]);
    const best = (a, b) => rank(a) - rank(b) || b.cp - a.cp;
    state.shown = [...inside.sort(state.desc ? best : (a, b) => best(b, a)), ...outside.sort((a, b) => b.cp - a.cp)];
  } else state.shown = found.sort(state.desc ? (a, b) => sort.cmp(b, a) : sort.cmp);
  const total = state.data.p.length, n = state.shown.length;
  say(n === total ? `${number.format(total)} Pokémon` : `${number.format(n)} of ${number.format(total)}`);
  layout(false);
}

/** The count, as big as fits. */
function say(text) {
  const c = $("count");
  c.style.fontSize = "";
  c.textContent = text;
  if (c.scrollWidth > c.clientWidth) c.style.fontSize = `${Math.max(11, (parseFloat(getComputedStyle(c).fontSize) * c.clientWidth) / c.scrollWidth - 0.3)}px`;
  // No room even then: the number alone.
  if (c.scrollWidth > c.clientWidth) c.textContent = text.replace(/ Pokémon$/, "");
}

const known = new Map();
/** Everyone's standing in a league, worked out off the page the first time: { list } by position once it's done. */
function ranks(sort) {
  const { evolutions } = state, key = `${sort.key} ${evolutions}`;
  if (!known.has(key)) {
    const made = { list: null };
    known.set(key, made);
    inWorker({ pvp: { cap: sort.cap, evolutions, mons: state.data.p.map((p) => ({ d: p.d, fl: p.fl, lv: p.lv, iv: p.iv })) } })
      .then((list) => { made.list = list; if (sortNow() === sort && state.evolutions === evolutions) refresh(); })
      .catch(() => {
        known.delete(key);
        if (sortNow() !== sort) return;
        state.sort = state.sorted && !state.sorted.pvp ? state.sorted.key : "cp";
        refresh();
        popup("Couldn't work out ranks", { notes: ["The game's stats didn't load. Check your connection and try again."] });
      });
  }
  return known.get(key);
}

// ---- Laying out ----------------------------------------------------------------------------

function columnsFor(view) {
  const room = $("main").clientWidth - 40;
  return view === "small" ? Math.max(5, Math.floor(room / 88)) : view === "large" ? Math.max(3, Math.floor(room / 138)) : 1;
}

/** Puts what's shown on the page. [keep]: stay at the same Pokémon, for another layout of the same list. */
async function layout(keep) {
  const { view, shown } = state, scroller = $("scroller");
  const anchor = keep && scroller.scrollTop > 4 ? state.shown[firstIndex()] : null;
  for (const b of $("views").children) b.setAttribute("aria-checked", String(b.dataset.view === view));
  const map = view === "map";
  $("empty").hidden = shown.length > 0;
  $("emptyText").textContent = "No Pokémon match";
  $("clearAll").hidden = !(active() || state.query.trim());
  if (!state.sorted) return; // still working out the first order
  scroller.hidden = map || !shown.length; $("pane").hidden = !map || !shown.length;
  picksChanged();
  if (map) {
    $("pin").hidden = $("rail").hidden = $("sign").hidden = true;
    if (shown.length) await showMap();
    return;
  }
  const columns = (state.columns = columnsFor(view)), sort = state.sorted;
  const sections = [];
  // A handful of results reads better as one block than as a heading per Pokémon.
  if (shown.length <= 30 && sort.key !== "dex") sections.push({ title: "", first: 0, count: shown.length });
  else shown.forEach((p, i) => { const title = sort.band(p), last = sections[sections.length - 1]; if (last?.title === title) last.count++; else sections.push({ title, first: i, count: 1 }); });
  const height = view === "small" ? 82 : view === "large" ? 152 : 54;
  const rows = [];
  for (const s of sections) {
    s.row = rows.length;
    rows.push(s.title ? { h: 32, section: s, make: () => heading(s) } : { h: 6, section: s, make: () => el("div") });
    for (let i = s.first; i < s.first + s.count; i += columns) {
      const items = shown.slice(i, Math.min(i + columns, s.first + s.count));
      rows.push({ h: height, section: s, first: i, make: () => (view === "list" ? row(items[0], shown) : tiles(items, columns, view)) });
    }
  }
  rows.push({ h: 16, section: sections[sections.length - 1], make: () => el("div") });
  state.sections = sections;
  // A short list needs no trail, so it gets the full width.
  const railed = shown.length > columns * 12;
  scroller.classList.toggle("railed", railed);
  $("rail").hidden = !railed; $("pin").classList.toggle("wide", !railed);
  list.rows = [];
  scroller.scrollTop = 0;
  list.set(rows);
  if (anchor) { const at = shown.indexOf(anchor), r = rows.findIndex((x) => x.first !== undefined && at < x.first + columns && at >= x.first); if (r >= 0) scroller.scrollTop = Math.max(0, list.tops[r] - 32); }
  list.update();
}

/** The Pokémon at the top of the page. */
function firstIndex() {
  const y = $("scroller").scrollTop + 33;
  for (let r = list.at(y); r < list.rows.length; r++) if (list.rows[r].first !== undefined) return list.rows[r].first;
  return 0;
}

const heading = (s) => el("div", { class: "heading", role: "heading", "aria-level": "2" }, el("span", { text: s.title }), el("span", { text: number.format(s.count) }));

function describe(p, value) {
  return [nameOf(p), `CP ${p.cp}`, p.iv && `${ivPct(p)}% IV`, ...marksOf(p).map((m) => m.label), value].filter(Boolean).join(", ");
}
const pressable = (p, cls, value) => el("div", { class: cls + (state.picks.has(p) ? " on" : ""), role: "button", tabindex: "0", "data-i": p.i, "aria-label": describe(p, value) });

function tiles(items, columns, view) {
  const line = el("div", { class: `line ${view}` });
  line.style.gridTemplateColumns = `repeat(${columns}, minmax(0, 1fr))`;
  const value = state.sorted.value, room = ($("scroller").clientWidth - 40) / columns - 4;
  for (const p of items) {
    const v = value?.(p), t = pressable(p, "tile " + view, v);
    if (view === "small") {
      const named = state.sorted.named, text = named ? nameOf(p) : v ?? String(p.cp), gold = state.sorted.pvp ? v === "#1" : ivSum(p) === 45;
      const val = el("div", { class: "val" + (gold ? " gold" : "") + (named ? " name" : text.length > 5 ? " long-val" : ""), text });
      // As big as fits, up to 13. Estimated, as measuring every tile would slow scrolling.
      if (named) val.style.fontSize = `${Math.min(13, Math.max(8, (room - (gold ? 11 : 2)) / ([...text].length * 0.6)))}px`;
      t.append(art(p, 2), val);
    } else {
      t.append(art(p, 8), el("div", { class: "n", text: nameOf(p) }),
        el("div", { class: "val" }, p.b ? img(first("reward/item", String(p.b), "0"), "", p.bn || "") : null, v ?? `CP ${p.cp}`),
        el("div", { class: "s" }, p.iv ? el("span", { class: ivClass(p), text: `${ivPct(p)}%` }) : null, el("span", { text: `Lv ${level(p.lv)}` })));
    }
    line.append(t);
  }
  return line;
}

function row(p, among) {
  const long = state.sorted.long?.(p), r = pressable(p, "row", long ?? state.sorted.value?.(p));
  r.among = among;
  const sub = [long ?? `Level ${level(p.lv)}`, p.n ? speciesName(p) : null, p.fl, p.cl, SIZE[p.sz], p.tr ? "Traded" : null].filter(Boolean).join(", ");
  r.append(el("i", { class: "tick" }), art(p), el("div", { class: "main" }, el("div", { class: "t" }, el("span", { text: nameOf(p) }), gender(p)), el("div", { class: "s", text: sub })),
    el("div", { class: "marks" }, marksOf(p).map((m) => mark(m))));
  if (p.iv) {
    const bars = el("div", { class: "bars", "aria-hidden": "true" }, p.iv.map((x) => { const i = el("i", { class: x === 15 ? "full" : "" }); i.style.setProperty("--v", x); return i; }));
    r.append(bars, el("div", { class: ivClass(p), text: `${ivPct(p)}%` }));
  }
  r.append(el("div", { class: "cp", text: String(p.cp) }));
  return r;
}

/** Tap to open, hold to select; once selecting, a tap ticks. */
function setupTiles(host) {
  let timer = 0, at = null, held = false;
  const target = (e) => e.target.closest?.("[data-i]");
  const flip = (p) => { toggle(state.picks, p); picksChanged(); };
  const use = (t) => { const p = state.data.p[+t.dataset.i]; if (state.choosing) flip(p); else openDetail(p, t.among || state.shown); };
  host.addEventListener("pointerdown", (e) => {
    const t = target(e);
    held = false; clearTimeout(timer);
    if (!t || e.button) return;
    at = { x: e.clientX, y: e.clientY };
    timer = setTimeout(() => { held = true; navigator.vibrate?.(15); state.choosing = true; flip(state.data.p[+t.dataset.i]); }, 450);
  });
  host.addEventListener("pointermove", (e) => { if (at && Math.hypot(e.clientX - at.x, e.clientY - at.y) > 9) clearTimeout(timer); });
  for (const n of ["pointerup", "pointercancel", "pointerleave", "scroll"]) host.addEventListener(n, () => clearTimeout(timer), { passive: true, capture: true });
  host.addEventListener("contextmenu", (e) => { if (target(e) && (held || e.pointerType === "touch")) e.preventDefault(); });
  host.addEventListener("click", (e) => { const t = target(e); if (held) { held = false; return; } if (t) use(t); });
  host.addEventListener("keydown", (e) => { const t = target(e); if (t && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); use(t); } });
}

// ---- The trail down the right edge ---------------------------------------------------------

let dragging = false;
function follow(y, h) {
  if (state.view === "map" || !list?.rows.length) return;
  const range = Math.max(1, list.height + 0 - h), f = Math.min(1, y / range);
  if (!dragging) moveMarker(f);
  // The heading of what's at the top stays there; the next one pushes it out.
  const s = list.rows[list.at(y)].section, pin = $("pin");
  pin.hidden = !s?.title || y <= 0;
  if (pin.hidden) return;
  if (pin.section !== s) { pin.section = s; pin.replaceChildren(heading(s)); }
  const next = state.sections[state.sections.indexOf(s) + 1];
  const room = next ? list.tops[next.row] - y : 99;
  pin.style.transform = room < 32 ? `translateY(${room - 32}px)` : "";
}
function moveMarker(f) {
  const rail = $("rail");
  rail.firstElementChild.style.transform = `translateY(${f * (rail.clientHeight - 32)}px)`;
  rail.setAttribute("aria-valuenow", String(Math.round(f * 100)));
}
function setupRail() {
  const rail = $("rail"), scroller = $("scroller"), sign = $("sign");
  let off = 0;
  const jump = (y) => {
    const track = rail.clientHeight - 32, f = Math.min(1, Math.max(0, (y - 16) / track));
    const range = list.height - scroller.clientHeight, sort = state.sorted;
    scroller.scrollTop = f * range;
    moveMarker(f);
    // What the sign names is beside the finger, not at the top of the page.
    let r = list.at(f * list.height);
    while (r > 0 && list.rows[r].first === undefined) r--;
    if (list.rows[r].first === undefined) r = list.rows.findIndex((x) => x.first !== undefined);
    const n = state.shown.length, i = f >= 0.999 ? n - 1 : list.rows[r].first, p = state.shown[i];
    sign.firstElementChild.textContent = (sort.sign || sort.value)(p);
    sign.lastElementChild.textContent = `${number.format(i)} above, ${number.format(n - i - 1)} below`;
    sign.style.transform = `translateY(${Math.min(Math.max(0, 16 + f * track - 44), rail.clientHeight - 88)}px)`;
  };
  const local = (e) => e.clientY - rail.getBoundingClientRect().top;
  rail.addEventListener("pointerdown", (e) => {
    rail.setPointerCapture(e.pointerId); e.preventDefault();
    const b = rail.firstElementChild.getBoundingClientRect(), d = b.top + b.height / 2 - e.clientY;
    // Taking hold of the marker off-centre doesn't move it.
    off = Math.abs(d) <= 22 ? d : 0;
    dragging = true; sign.hidden = false; scroller.classList.add("dim");
    jump(local(e) + off);
  });
  rail.addEventListener("pointermove", (e) => { if (dragging) jump(local(e) + off); });
  const end = () => { dragging = false; sign.hidden = true; scroller.classList.remove("dim"); };
  rail.addEventListener("pointerup", end); rail.addEventListener("pointercancel", end);
  rail.addEventListener("keydown", (e) => {
    const page = scroller.clientHeight * 0.9, by = { ArrowDown: 80, ArrowUp: -80, PageDown: page, PageUp: -page }[e.key];
    if (by) scroller.scrollTop += by; else if (e.key === "Home") scroller.scrollTop = 0; else if (e.key === "End") scroller.scrollTop = list.height; else return;
    e.preventDefault();
  });
}

// ---- The map (loaded when it's first opened) -----------------------------------------------

let worker = null, waiting = new Map(), jobs = 0;
/** Runs a job off the page. */
function inWorker(message) {
  if (!worker) {
    worker = new Worker(new URL("worker.js", import.meta.url), { type: "module" });
    worker.onmessage = ({ data: m }) => { const w = waiting.get(m.id); waiting.delete(m.id); if (m.error) w?.no(new Error(m.error)); else w?.yes(m.result); };
    worker.onerror = () => { waiting.forEach((w) => w.no(new Error("worker"))); waiting.clear(); };
  }
  return new Promise((yes, no) => { const id = ++jobs; waiting.set(id, { yes, no }); worker.postMessage({ ...message, id }); });
}
async function loadMap() {
  if (!mapCode) {
    mapCode = await import("./map.js");
    if (typeof OffscreenCanvas !== "undefined") mapCode.useTileWorker((tile, pixels) => inWorker({ tile, pixels }));
    await document.fonts?.load("800 15px Overpass").catch(() => {});
  }
  return mapCode;
}
async function showMap() {
  const { CatchPane } = await loadMap();
  if (state.view !== "map") return;
  if (!pane) { pane = new CatchPane($("pane"), { data: state.data, row, rowHeight: 54, openSources: sources, camera: null }); setupTiles(pane.scroller); }
  pane.set(state.shown);
}

// ---- Picking several -----------------------------------------------------------------------

function setupPicking() {
  $("stopPicking").addEventListener("click", () => choosing(false));
  $("pickAll").addEventListener("click", () => { state.shown.forEach((p) => state.picks.add(p)); picksChanged(); });
  $("copySearch").addEventListener("click", copySearch);
  $("copyList").addEventListener("click", () => copyList());
}
function choosing(on) { state.choosing = on; if (!on) state.picks.clear(); picksChanged(); }
let ready = null;
function picksChanged() {
  const { picks, shown } = state, on = !!state.choosing;
  $("tools").hidden = on; $("picking").hidden = !on;
  $("actions").hidden = !picks.size;
  $("picked").textContent = picks.size ? `${number.format(picks.size)} selected` : "Tap the ones you want";
  $("pickAll").hidden = shown.every((p) => picks.has(p));
  $("pickAll").textContent = `Select all ${number.format(shown.length)}`;
  document.querySelector("main").classList.toggle("choosing", on);
  list.box.style.marginBottom = on ? "72px" : "";
  for (const t of document.querySelectorAll("main [data-i]")) t.classList.toggle("on", picks.has(state.data.p[+t.dataset.i]));
  ready = null;
}

function findSearch() {
  const picks = [...state.picks].map((p) => p.i);
  // Big groups take a moment, so it's worked out off the page where that's possible.
  return (ready ??= searchWorker(picks).catch(() => selectionSearch(picks.map((i) => state.data.p[i]), state.ctx)));
}
let searcher = null, searcherBusy = false;
function searchWorker(picks) {
  if (searcherBusy) { searcher.terminate(); searcher = null; }
  if (!searcher) { searcher = new Worker(new URL("worker.js", import.meta.url), { type: "module" }); searcher.postMessage({ collection: state.data }); }
  searcherBusy = true;
  return new Promise((yes, no) => {
    searcher.onmessage = ({ data: m }) => { searcherBusy = false; yes(m.result); };
    searcher.onerror = () => { searcherBusy = false; searcher = null; no(new Error("worker")); };
    searcher.postMessage({ picks });
  });
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

async function copySearch() {
  popup("Working it out…");
  const r = await findSearch();
  const others = `${number.format(r.others)} ${r.others === 1 ? "other" : "others"}`;
  const exact = r.others === 0 && !r.needs;
  const done = async (notes) => {
    const ok = await copyText(r.text);
    if (!state.data.whole) notes.push("Only part of the storage was shared, so it may find others too.");
    if (r.today) notes.push("Use it soon: it goes by how many days ago they were caught.");
    popup(ok ? "Copied" : "Copy this search", { ok, notes: ["Paste it in the storage this collection came from.", ...notes], text: ok ? null : r.text });
  };
  if (exact) return done([]);
  const why = r.needs
    ? [`An exact search would be at least ${number.format(r.needs)} characters, and the game only takes ${number.format(GAME_LIMIT)}. Try fewer Pokémon at a time.`, r.text ? `The closest one that fits also finds ${others}.` : null]
    : [`It would also find ${others} that the game's search can't tell apart from your picks.`];
  popup("No exact search", { notes: why.filter(Boolean), action: r.text ? ["Copy anyway", () => done([`It also finds ${others}.`])] : null });
}

/** "Shiny Pikachu, CP 764, 96% IV (15/14/14), level 25", one per line. */
async function copyList() {
  const text = [...state.picks].sort((a, b) => b.cp - a.cp).map((p) => {
    const words = marksOf(p).filter((m) => m.key !== "favorite" && m.key !== "buddy").map((m) => m.label);
    return [[...words, p.fl, speciesName(p)].filter(Boolean).join(" "), `CP ${p.cp}`, p.iv && `${ivPct(p)}% IV (${p.iv.join("/")})`, `level ${level(p.lv)}`].filter(Boolean).join(", ");
  }).join("\n");
  const ok = await copyText(text);
  popup(ok ? "Copied" : "Copy this list", { ok, notes: ok ? [`${number.format(state.picks.size)} Pokémon, one per line.`] : [], text: ok ? null : text });
}

// ---- Menus and panels ----------------------------------------------------------------------

function menu(from, items) {
  const box = el("div", { class: "menu", role: "menu" }, items.map((i) => (i ? el("button", { type: "button", role: i.on === undefined ? "menuitem" : "menuitemradio", "aria-checked": i.on === undefined ? null : String(i.on), text: i.label, onclick: () => { box.close(); i.act(); } }) : el("hr"))));
  float(from, box);
}

/** Puts [box] beside [from] until something else is pressed. */
function float(from, box) {
  document.querySelector(".menu")?.close();
  const close = () => { box.remove(); removeEventListener("pointerdown", outside, true); removeEventListener("keydown", key, true); };
  const outside = (e) => { if (!box.contains(e.target)) { close(); if (from.contains(e.target)) from.addEventListener("click", (c) => c.stopImmediatePropagation(), { capture: true, once: true }); } };
  const key = (e) => {
    if (e.key === "Escape") { e.stopPropagation(); close(); from.focus(); }
    const all = [...box.querySelectorAll("button")], step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) { e.preventDefault(); all[(all.indexOf(document.activeElement) + step + all.length) % all.length].focus(); }
  };
  box.close = close;
  document.body.append(box);
  const r = from.getBoundingClientRect();
  box.style.top = `${Math.max(8, Math.min(r.bottom + 6, innerHeight - box.offsetHeight - 8))}px`;
  box.style.left = `${Math.max(8, Math.min(r.right - box.offsetWidth, innerWidth - box.offsetWidth - 8))}px`;
  addEventListener("pointerdown", outside, true); addEventListener("keydown", key, true);
  (box.querySelector("[aria-checked=true]") || box.querySelector("button")).focus({ preventScroll: true });
}

function sortMenu(sorts) {
  const box = el("div", { class: "menu sorts", role: "dialog", "aria-label": "Sort by" });
  // A new sort starts the way round you'd expect; the arrow turns it.
  const pick = (s) => { box.close(); if (s.key === state.sort) return; state.sort = s.key; state.desc = !s.up; store("sort", s.key); store("desc", state.desc ? "1" : "0"); refresh(); };
  const tiles = (keys) => el("div", { class: "pick", role: "radiogroup" }, keys.map((k) => sorts.find((s) => s.key === k)).filter(Boolean).map((s) =>
    el("button", { type: "button", role: "radio", "aria-checked": String(s.key === state.sort), onclick: () => pick(s) }, el("b", { text: s.label }), s.detail ? el("span", { text: s.detail }) : null)));
  const [basic, pvp, more] = MENU.map(tiles);
  box.append(el("h3", { text: "Sort by" }), basic);
  if (pvp.childElementCount) {
    const evolutions = el("button", { type: "button", class: "switch", role: "switch", "aria-checked": String(state.evolutions), onclick: () => {
      state.evolutions = !state.evolutions; store("evolutions", state.evolutions ? "1" : "0"); evolutions.setAttribute("aria-checked", String(state.evolutions));
      if (sortNow().pvp) refresh();
    } }, el("span", { text: "Include evolutions" }), el("i"));
    pvp.classList.add("two-up");
    box.append(el("h3", { text: "PvP IV rank" }), pvp, evolutions);
  }
  if (more.childElementCount) { more.classList.add("one-up"); box.append(el("h3", { text: "More" }), more); }
  float($("sort"), box);
}

let lastFocus = null;
function setupPanel() {
  const veil = $("veil");
  veil.addEventListener("click", (e) => { if (e.target === veil) closePanel(); });
  addEventListener("popstate", () => { if (!veil.hidden) hidePanel(); });
  document.addEventListener("keydown", (e) => {
    if (veil.hidden) { if (e.key === "Escape" && state.choosing) choosing(false); return; }
    if (e.key === "Escape") closePanel();
    else if (e.key === "ArrowRight" && state.detail) step(1);
    else if (e.key === "ArrowLeft" && state.detail) step(-1);
    else if (e.key === "Tab") {
      const all = [...$("panel").querySelectorAll("button:not(:disabled), a, input")], at = all.indexOf(document.activeElement);
      if (all.length && (e.shiftKey ? at <= 0 : at === all.length - 1)) { e.preventDefault(); all[e.shiftKey ? all.length - 1 : 0].focus(); }
    }
  });
  let sx = 0, sy = 0;
  $("panel").addEventListener("touchstart", (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  $("panel").addEventListener("touchend", (e) => {
    if (!state.detail) return;
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
  }, { passive: true });
}
/** Back closes a panel instead of leaving the page. */
function openPanel(kind, label, ...content) {
  const panel = $("panel");
  panel.querySelectorAll(".place").forEach((m) => m.close?.());
  panel.className = `panel ${kind}`;
  panel.setAttribute("aria-label", label);
  panel.replaceChildren(...content.flat().filter(Boolean));
  if (!$("veil").hidden) return;
  lastFocus = document.activeElement;
  $("veil").hidden = false;
  history.pushState({ panel: true }, "");
  panel.focus({ preventScroll: true });
}
function hidePanel() {
  $("panel").querySelectorAll(".place").forEach((m) => m.close?.());
  $("panel").replaceChildren();
  $("veil").hidden = true;
  state.detail = null;
  lastFocus?.isConnected && lastFocus.focus({ preventScroll: true });
}
function closePanel() { if (history.state?.panel) history.back(); else hidePanel(); }

const X = "M6 6L18 18M18 6L6 18";
const topBar = (title, ...more) => el("div", { class: "top" }, el("button", { type: "button", "aria-label": "Close", onclick: closePanel }, icon(X, 24)), el("h2", { text: title }), ...more);

function popup(title, { ok = null, notes = [], text = null, action = null } = {}) {
  const badge = ok === null && !notes.length ? null : el("div", { class: "badge" + (ok || text ? "" : " warn") }, icon(ok || text ? "M5.500 12.500L10 17L18.500 7.500" : "M12 5V13M12 18.500V18.600", 44, { width: 3 }));
  openPanel("popup", title, badge, el("h2", { text: title }), ...notes.map((n) => el("p", { text: n })), text ? el("pre", { text, tabindex: "0" }) : null,
    el("div", { class: "two" }, el("button", { type: "button", class: "outline", text: "Close", onclick: closePanel }), action ? el("button", { type: "button", class: "solid", text: action[0], onclick: action[1] }) : null));
}

function filterPanel() {
  const counts = state.counts, d = state.data;
  const body = el("div", { class: "body pad" }), show = el("button", { type: "button", class: "solid", onclick: closePanel });
  const clear = el("button", { type: "button", class: "soft", text: "Clear all", onclick: () => { state.filters.clear(); state.types.clear(); state.cp = state.iv = null; changed(); fill(); } });
  const changed = () => { refresh(); show.textContent = `Show ${number.format(state.shown.length)} Pokémon`; clear.disabled = !active(); clear.style.opacity = active() ? "" : ".45"; };
  const press = (b, set, x) => { toggle(set, x); b.setAttribute("aria-pressed", String(set.has(x))); changed(); };
  const fill = () => {
    body.replaceChildren(el("div", { class: "pairs" }, FILTER_ORDER.filter(offered).map((k) => {
      const f = filterOf(k);
      return el("button", { type: "button", class: "pair", "aria-pressed": String(state.filters.has(k)), onclick: (e) => press(e.currentTarget, state.filters, k) }, f.mark ? mark(f.mark) : null, el("span", { text: f.label }), el("b", { text: number.format(counts[k]) }));
    })));
    if (d.p.some((p) => p.t)) body.append(el("h3", { text: "Type" }), el("div", { class: "types" }, d.types.slice(1).map((name, i) =>
      el("button", { type: "button", "aria-pressed": String(state.types.has(i + 1)), "aria-label": name, title: name, onclick: (e) => press(e.currentTarget, state.types, i + 1) }, typeIcon(i + 1)))));
    const top = Math.max(100, Math.ceil(d.p.reduce((m, p) => Math.max(m, p.cp), 0) / 100) * 100);
    body.append(el("h3", { text: "Range" }), range("CP", state.cp, top, 100, (n) => number.format(n), (r) => { state.cp = r; changed(); }));
    if (has("iv")) body.append(range("IV", state.iv, 100, 1, (n) => `${n}%`, (r) => { state.iv = r; changed(); }));
  };
  fill(); changed();
  openPanel("", "Filters", el("div", { class: "filters-top" }, el("h2", { text: "Filters" }), clear), body, el("div", { class: "foot" }, show));
}

/** A two-ended slider. The top of it means no upper limit, so nothing above is ever hidden. */
function range(label, value, max, step, text, onChange) {
  const end = (v, name) => el("input", { type: "range", min: "0", max: String(max), step: String(step), value: String(v), "aria-label": `${label}, ${name}` });
  const a = end(value?.[0] ?? 0, "at least"), b = end(Math.min(value?.[1] ?? max, max), "at most"), ends = el("div", { class: "ends" }, a, b), says = el("span");
  const show = () => {
    const lo = +a.value, hi = +b.value;
    // Each end's middle sits half a knob in from the edge.
    const at = (v) => `calc(13px + (100% - 26px) * ${v / max})`;
    ends.style.setProperty("--a", at(lo)); ends.style.setProperty("--b", at(hi));
    says.textContent = lo <= 0 && hi >= max ? "Any" : hi >= max ? `${text(lo)}+` : lo <= 0 ? `Up to ${text(hi)}` : `${text(lo)} to ${text(hi)}`;
    a.style.zIndex = lo > max / 2 ? 1 : 0;
  };
  a.addEventListener("input", () => { if (+a.value > +b.value) a.value = b.value; show(); });
  b.addEventListener("input", () => { if (+b.value < +a.value) b.value = a.value; show(); });
  for (const i of [a, b]) i.addEventListener("change", () => onChange(+a.value <= 0 && +b.value >= max ? null : [+a.value, +b.value >= max ? Infinity : +b.value]));
  show();
  return el("div", { class: "range" }, el("b", { text: label }), ends, says);
}

// ---- One Pokémon ---------------------------------------------------------------------------

function openDetail(p, among) { state.detail = { among, at: among.indexOf(p) }; showDetail(); }
function step(by) {
  const d = state.detail, next = d.at + by;
  if (next < 0 || next >= d.among.length) return;
  d.at = next;
  showDetail();
}
const kv = (label, ...value) => el("div", { class: "kv" }, el("span", { text: label }), el("div", {}, ...value));
const card = (title, ...rows) => (rows.flat().some(Boolean) ? el("section", { class: "card" }, title ? el("h3", { text: title }) : null, ...rows) : null);

function showDetail() {
  const { among, at } = state.detail, p = among[at], d = state.data;
  const move = (by, label, path) => el("button", { type: "button", "aria-label": label, disabled: by < 0 ? at === 0 : at >= among.length - 1, onclick: () => step(by) }, icon(path, 24, { width: 2.8 }));
  const top = topBar(nameOf(p), el("span", { text: `${number.format(at + 1)} of ${number.format(among.length)}` }), move(-1, "Previous", "M14.500 5L8 12L14.500 19"), move(1, "Next", "M9.500 5L16 12L9.500 19"));
  const flags = [...marksOf(p).map((m) => [m.label, m]), SIZE[p.sz] && [SIZE[p.sz]], p.tr && ["Traded"], p.bg && ["Background"]].filter(Boolean);
  const body = el("div", { class: "body" });
  const add = (c) => c && body.append(c);

  add(el("section", { class: "card hero" }, art(p),
    flags.length ? el("div", { class: "flags" }, flags.map(([label, m]) => el("span", { class: "flag" }, m ? mark(m) : null, label))) : el("div", { class: "flags" }),
    el("div", { class: "big" }, el("span", { text: `CP ${p.cp}` }), p.iv ? el("span", { class: ivClass(p), text: `${ivPct(p)}%` }) : null, el("span", { text: `Lv ${level(p.lv)}` })),
    el("div", { class: "sub" }, speciesName(p), " ", gender(p), [p.fl, p.cl, `#${p.d}`].filter(Boolean).map((t) => ` · ${t}`).join(""))));
  if (p.iv) add(card("IVs", ["Attack", "Defense", "HP"].map((label, i) => {
    const bar = el("i", { class: p.iv[i] === 15 ? "full" : "" });
    bar.style.setProperty("--v", p.iv[i]);
    return el("div", { class: "stat" }, el("span", { text: label }), bar, el("b", { text: String(p.iv[i]) }));
  })));
  if (p.pvp?.length) add(card("PvP", p.pvp.map(([league, rank, pct, target]) => {
    const [name, color] = LEAGUE[league] || [league, "#8E8272"];
    const tag = el("span", { class: "league", text: league, title: name });
    tag.style.color = color; tag.style.background = color + "26";
    return el("div", { class: "kv" }, tag, el("b", { text: `#${number.format(rank)}` }), el("span", { text: `${pct}%` }), el("div", { text: target && target !== speciesName(p) ? target : "" }));
  })));
  if (p.m) {
    const show = (id) => (id ? [typeIcon(d.moves?.[id]?.[1] || 0), d.moves?.[id]?.[0] || `Move ${id}`] : ["—"]);
    add(card("Moves", kv("Fast", ...show(p.m[0])), kv("Charged", ...show(p.m[1])), p.m[2] ? kv("Second charged", ...show(p.m[2])) : null));
  }
  add(card("Details",
    p.t ? kv("Type", ...p.t.map(typeIcon), p.t.map((t) => d.types[t]).join(" / ")) : null, kv("Max HP", String(p.hp)),
    p.h !== undefined ? kv("Height", `${p.h.toFixed(2)} m`) : null, p.w !== undefined ? kv("Weight", `${p.w.toFixed(2)} kg`) : null,
    p.sc !== undefined ? kv("Showcase score", `about ${p.sc}`) : null, p.dt ? kv("Caught", date(p.dt)) : null, p.o ? kv("How", p.o) : null,
    p.tr ? kv("Traded", p.tr > 1 ? date(p.tr) : "Yes") : null, p.b ? kv("Ball", img(first("reward/item", String(p.b), "0"), ""), p.bn || "") : null,
    p.bg ? kv(d.backgrounds?.[p.bg]?.[1] ? "Special background" : "Location background", d.backgrounds?.[p.bg]?.[0] || `#${p.bg}`) : null,
    p.ml > 0 ? kv("Mega level", MEGA_LEVEL[p.ml] || String(p.ml)) : null));
  if (p.mm?.length) add(card(p.mx === 2 ? "Gigantamax" : "Dynamax", p.mm.map(([t, lv]) => kv(MAX_MOVE[t] || `Max move ${t}`, `Level ${lv}`))));
  if (p.tg?.length) add(card("Tags", el("div", { class: "tags" }, p.tg.map((t) => el("span", { class: "flag", text: t })))));
  const place = p.l !== undefined && has("loc") ? d.places?.[p.l] : null;
  if (place) {
    const box = card("Where it was caught", el("p", { class: "note", text: place[2] < 0.5 ? "Exact spot" : `Somewhere in this area, about ${Math.round(place[2])} km wide` }));
    box.querySelector(".note").style.padding = "0 16px";
    add(box);
    loadMap().then(({ placeMap }) => { if (box.isConnected) box.append(placeMap(place, sources)); });
  }
  openPanel("details", nameOf(p), top, body);
}

// ---- Help ----------------------------------------------------------------------------------

const reading = (title, cls, ...content) => { state.detail = null; openPanel("details", title, topBar(title), el("div", { class: "body" }, el("section", { class: "card hero " + cls }, ...content))); };

function help() {
  const rows = [
    ["Combine", "& means and, a comma means or, ! means not: shiny&!traded, 4*,3*&legendary"], ["Ranges", "cp2500-, cp-1500, hp100-200, year2024, age-30, count10-"],
    ["Decimals", "level40-, height1.5-, weight-10"], ["IV %", "iv95-100, iv90-, iv-10, iv96. Only here and in the app, not in the game"], ["IVs", "0* to 4* for appraisal stars; 0 to 4 before attack, defense or hp (0, 1-5, 6-10, 11-14, 15)"],
    ["Names", "Start of a name or nickname; +eevee finds the whole family; 1-151 finds dex numbers"], ["Moves", "@fire, @thunder, @special; @1, @2 and @3 for fast, charged and second charged"],
    ["Types", "fire, water; <fire is weak to fire; >water has a move strong against water"],
    ["Kind", "shiny, lucky, shadow, purified, favorite, costume, legendary, mythical, ultrabeast, male, female, xxs, xs, xl, xxl, dynamax, gigantamax"],
    ["Where from", "raid, remoteraid, hatched, research, gbl, rocket, traded, kanto to paldea"], ["Other", "background, mighty, maxmove2-, buddy5"],
  ];
  reading("Search help", "help", el("p", { text: "It works like the search in the game. Anything that wasn't shared finds nothing." }), ...rows.map(([a, b]) => el("div", {}, el("b", { text: a }), b)));
}
function about() {
  reading("About this page", "sources", el("p", { text: "Shared from Pogo Scanner. It shows what the owner chose to share, as it was on the day they shared it." }),
    el("p", {}, el("a", { href: "../", text: "What is Pogo Scanner?" })),
    el("p", { text: "Pokémon pictures come from the UICONS community icon set. PvP ranks are worked out on this page, with stats from PvPoke." }), el("p", { text: "Not affiliated with Niantic, Scopely, Nintendo or The Pokémon Company." }));
}
function sources() {
  reading("Map sources", "sources", el("p", {}, "Roads, water and names: © ", el("a", { href: "https://www.openstreetmap.org/copyright", target: "_blank", rel: "noopener", text: "OpenStreetMap contributors" }), ", © OpenMapTiles, served by OpenFreeMap."),
    el("p", { text: "Contour lines: Terrain Tiles by Mapzen, on AWS Open Data." }), el("p", { class: "fine", text: HEIGHT_CREDITS }));
}
const HEIGHT_CREDITS = "ArcticDEM terrain data: DEMs were created from DigitalGlobe, Inc., imagery and funded under National Science " +
    "Foundation awards 1043681, 1559691 and 1542736. Australia © Commonwealth of Australia (Geoscience Australia) 2017. Austria © offene Daten " +
    "Österreichs – Digitales Geländemodell (DGM) Österreich. Canada: contains information licensed under the Open Government Licence – Canada. " +
    "Europe: produced using Copernicus data and information funded by the European Union – EU-DEM layers. Global ETOPO1: U.S. National Oceanic " +
    "and Atmospheric Administration. Mexico: INEGI, Continental relief, 2016. New Zealand: Copyright 2011 Crown copyright (c) Land Information " +
    "New Zealand and the New Zealand Government (All rights reserved). Norway © Kartverket. United Kingdom © Environment Agency copyright and/or " +
    "database right 2015. All rights reserved. United States 3DEP and global GMTED2010 and SRTM: courtesy of the U.S. Geological Survey.";

start();
