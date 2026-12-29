// Pokémon GO's storage search for a shared collection. A port of the app's core/PokemonSearch.kt, working
// on the shared payload (see core/CollectionShare.kt). Searches that need data the owner didn't share
// (or that never leaves the phone, like distance and weather) find nothing, as the game does without data.
//
// `&` or `|` = AND, `,` `;` `:` = OR, `!` = NOT, ranges as N, N-M, N-, -N.

const RANGE = /^(\d*)(-?)(\d*)$/;
const RANGED = [
  "countcandyxl", "countcandy", "candykm", "count", "distance", "gigantamax", "dynamax",
  "maxmove", "maxguard", "maxspirit", "buddy", "mega", "year", "age", "cp", "hp",
];
const SHORTCUTS = { mega: "0-", count: "2-", dynamax: "1-", gigantamax: "1-" };
const REGIONS = ["kanto", "johto", "hoenn", "sinnoh", "unova", "kalos", "alola", "galar", "hisui", "paldea"];
// Every keyword the phone answers and sends as a flag (CollectionShare.FLAG_GROUPS).
const FLAG_KEYWORDS = [
  "legendary", "mythical", "ultrabeast", "eggsonly", "fusion", "item", "tradeevolve", "evolvequest", "mighty",
  "evolve", "evolvenew", "megaevolve",
  "raid", "remoteraid", "megaraid", "primalraid", "hatched", "research", "gbl", "rocket", "snapshot", "party",
  "hypertraining", "languagetag", "adventureeffect",
  "locationbackground", "specialbackground",
];
const ALIASES = { ultrabeasts: "ultrabeast", "ultra beast": "ultrabeast", "ultra beasts": "ultrabeast", favourite: "favorite", profilebackground: "background", event: "costume" };

/** "N", "N-M", "N-", "-N" -> [lo, hi]; M of 0 means "N-"; reversed ends are swapped. Null if not a range. */
export function range(s) {
  const m = RANGE.exec(s);
  if (!m) return null;
  const [, a, dash, b] = m;
  if (a === "" && b === "") return null;
  const lo = a === "" ? null : Number(a);
  const hi = b === "" ? null : Number(b);
  if (dash === "") return lo === null ? null : [lo, lo];
  if (lo === null) return [0, hi ?? Infinity];
  if (hi === null || hi === 0) return [lo, Infinity];
  return hi < lo ? [hi, lo] : [lo, hi];
}

const inRange = (v, r) => v >= r[0] && v <= r[1];

/** Like range() with decimals, ends included; with bucket, a single value covers what starts with it. */
export function decimalRange(s, bucket) {
  const m = /^(\d*\.?\d*)(-?)(\d*\.?\d*)$/.exec(s);
  if (!m) return null;
  const [, a, dash, b] = m;
  const lo = a === "" || a === "." ? null : Number(a);
  const hi = b === "" || b === "." ? null : Number(b);
  if (lo === null && hi === null) return null;
  if (dash === "") {
    if (lo === null) return null;
    if (!bucket) return [lo, lo + 1e-9];
    const decimals = a.includes(".") ? a.split(".")[1].length : 0;
    return [lo, lo + Math.pow(10, -decimals) - 1e-9];
  }
  if (lo === null) return [0, hi];
  if (hi === null || hi === 0) return [lo, Infinity];
  return hi < lo ? [hi, lo] : [lo, hi];
}

/** Everything a search needs besides the Pokémon: built once per payload. */
export function searchContext(data, now = Date.now()) {
  const types = (data.types || []).map((t) => t.toLowerCase());
  const flagIndex = new Map((data.flags || []).map((f, i) => [f, i]));
  const countByDex = new Map();
  for (const p of data.p) countByDex.set(p.d, (countByDex.get(p.d) || 0) + 1);
  const familyNames = new Map();
  for (const [fam, dexes] of Object.entries(data.families || {})) {
    familyNames.set(Number(fam), dexes.map((d) => (data.species[d] || "").toLowerCase()));
  }
  const tagNames = new Set();
  for (const p of data.p) for (const n of p.tg || []) tagNames.add(n.toLowerCase());
  return { data, types, flagIndex, countByDex, familyNames, tagNames, now, species: data.species || {}, moves: data.moves || {}, chart: data.chart };
}

export function matcher(query, ctx) {
  const groups = query.toLowerCase().split(/[&|]/)
    .map((g) => g.split(/[,;:]/).map((s) => s.trim()).filter((s) => s.length > 0))
    .filter((g) => g.length > 0);
  if (groups.length === 0) return () => true;
  const compiled = groups.map((g) => g.map((t) => term(t, ctx)));
  return (p) => compiled.every((or) => or.some((t) => t(p)));
}

function term(raw, ctx) {
  let t = raw;
  let negate = false;
  while (t.startsWith("!")) {
    negate = !negate;
    t = t.substring(1).trim();
  }
  if (t === "") return () => !negate;
  const positive = phrase(t, ctx);
  return negate ? (p) => !positive(p) : positive;
}

const NONE = () => false;

function phrase(t, ctx) {
  switch (t[0]) {
    case "+": return family(t.substring(1).trim(), ctx);
    case "@": return moves(t.substring(1).trim(), ctx);
    case "#": return tag(t.substring(1).trim());
    case "<": {
      const a = typeIndex(t.substring(1).trim(), ctx);
      if (a === null || !ctx.chart) return NONE;
      return (p) => (p.t || []).reduce((acc, d) => acc * (ctx.chart[a]?.[d] ?? 1), 1) > 1.01;
    }
    case ">": {
      const d = typeIndex(t.substring(1).trim(), ctx);
      if (d === null || !ctx.chart) return NONE;
      return (p) => (p.m || []).some((m) => m !== 0 && (ctx.chart[moveType(m, ctx)]?.[d] ?? 1) > 1.01);
    }
  }

  // {N}attack / {N}defense / {N}hp: IV buckets 0 / 1-5 / 6-10 / 11-14 / 15.
  let m = /^([\d-]+)(attack|defense|hp)$/.exec(t);
  if (m) {
    const r = range(m[1]);
    if (!r) return NONE;
    const slot = m[2] === "attack" ? 0 : m[2] === "defense" ? 1 : 2;
    return (p) => {
      if (!p.iv) return false;
      const iv = p.iv[slot];
      const bucket = iv === 0 ? 0 : iv <= 5 ? 1 : iv <= 10 ? 2 : iv <= 14 ? 3 : 4;
      return inRange(bucket, r);
    };
  }
  // iv95-100, iv90-, iv-10, iv96: overall IV %, rounded the way it's shown. Only here and in the app, not in the game.
  m = /^iv([\d-]+)%?$/.exec(t);
  if (m) {
    const r = range(m[1]);
    if (!r) return NONE;
    return (p) => !!p.iv && inRange(Math.round(((p.iv[0] + p.iv[1] + p.iv[2]) * 100) / 45), r);
  }
  // {N}*: appraisal stars by IV sum.
  m = /^([\d-]+)\*$/.exec(t);
  if (m) {
    const r = range(m[1]);
    if (!r) return NONE;
    return (p) => {
      if (!p.iv) return false;
      const sum = p.iv[0] + p.iv[1] + p.iv[2];
      const stars = sum <= 22 ? 0 : sum <= 29 ? 1 : sum <= 36 ? 2 : sum <= 44 ? 3 : 4;
      return inRange(stars, r);
    };
  }
  // Decimal ranges: level30-, level40.5, height1.5-2, weight-10 (m and kg), ends included. A single height or
  // weight covers what starts with it ("height1.5" is 1.50 up to 1.59...); a single level is that level.
  m = /^(level|height|weight)([\d.]*-?[\d.]*)$/.exec(t);
  if (m) {
    const r = decimalRange(m[2], m[1] !== "level");
    if (!r) return NONE;
    if (m[1] === "level") return (p) => p.lv >= r[0] && p.lv <= r[1];
    const key = m[1] === "height" ? "h" : "w";
    return (p) => p[key] !== undefined && p[key] > 0 && p[key] >= r[0] && p[key] <= r[1];
  }
  // Ranged phrases: cp2500-, year2020, mega1-, dynamax3...
  const name = RANGED.find((n) => t.startsWith(n));
  if (name) {
    const rest = t.substring(name.length) || SHORTCUTS[name] || "";
    if (rest !== "" && RANGE.test(rest)) {
      const r = name === "distance" && !rest.includes("-") ? range("-" + rest) : range(rest);
      if (!r) return NONE;
      return ranged(name, r, ctx);
    }
  }
  // Dex number ranges.
  if (/\d/.test(t) && RANGE.test(t)) {
    const r = range(t);
    if (!r) return NONE;
    return (p) => inRange(p.d, r);
  }
  const kw = keyword(ALIASES[t] || t, ctx);
  if (kw) return kw;
  // A tag's own name, else a species name or nickname.
  if (ctx.tagNames.has(t)) return (p) => (p.tg || []).some((n) => n.toLowerCase() === t);
  return (p) => nameMatches(p, t, ctx);
}

/** Whether the phone answered [name] with yes for this Pokémon. */
export function hasFlag(p, name, ctx) {
  const i = ctx.flagIndex.get(name);
  return i !== undefined && p.k !== undefined && p.k.includes(i);
}

function flag(name, ctx) {
  const i = ctx.flagIndex.get(name);
  if (i === undefined) return NONE;
  return (p) => p.k !== undefined && p.k.includes(i);
}

function keyword(t, ctx) {
  const type = typeIndex(t, ctx);
  if (type !== null) return (p) => (p.t || []).includes(type);
  if (REGIONS.includes(t)) return (p) => p.rg === t;
  if (FLAG_KEYWORDS.includes(t)) return flag(t, ctx);
  switch (t) {
    case "male": return (p) => p.g === 1;
    case "female": return (p) => p.g === 2;
    case "genderunknown": return (p) => p.g === 3;
    case "xxs": return (p) => p.sz === 1;
    case "xs": return (p) => p.sz === 2;
    case "xl": return (p) => p.sz === 4;
    case "xxl": return (p) => p.sz === 5;
    // Newer outfits are forms, not costume numbers; the phone knows which. Older links don't say.
    case "costume": return (p) => !!p.c || hasFlag(p, "costume", ctx);
    case "background": return (p) => !!p.bg;
    case "shadow": return (p) => p.a === 1;
    case "purified": return (p) => p.a === 2;
    case "shiny": return (p) => !!p.s;
    case "lucky": return (p) => !!p.lk;
    case "favorite": return (p) => !!p.fv;
    case "traded": return (p) => !!p.tr;
    case "candyxl": return (p) => p.lv > 40;
    // Not shared: these find nothing.
    case "defender": case "exraid": return NONE;
  }
  return null;
}

function ranged(name, r, ctx) {
  switch (name) {
    case "cp": return (p) => inRange(p.cp, r);
    case "hp": return (p) => inRange(p.hp, r);
    case "year": {
      const fix = (y) => (y >= 0 && y <= 99 ? 2000 + y : y);
      const years = [fix(r[0]), fix(r[1])];
      return (p) => !!p.dt && inRange(new Date(p.dt).getFullYear(), years);
    }
    case "age": return (p) => !!p.dt && inRange(Math.floor((ctx.now - p.dt) / 86_400_000), r);
    // Lower buddy levels aren't shared (they come from km walked); a Best Buddy is level 5.
    case "buddy": return (p) => inRange(p.bb ? 5 : 0, r);
    case "mega": return (p) => p.ml !== undefined && inRange(p.ml, r);
    case "count": return (p) => inRange(ctx.countByDex.get(p.d) || 0, r);
    case "countcandy": return (p) => inRange(ctx.data.candy?.[p.fm]?.[0] ?? 0, r);
    case "countcandyxl": return (p) => inRange(ctx.data.candy?.[p.fm]?.[1] ?? 0, r);
    case "candykm": return (p) => p.ck !== undefined && inRange(Math.trunc(p.ck), r);
    case "dynamax": return (p) => p.mx === 1 && inRange((p.mm || []).filter((x) => x[1] > 0).length, r);
    case "gigantamax": return (p) => p.mx === 2 && inRange((p.mm || []).filter((x) => x[1] > 0).length, r);
    case "maxmove": case "maxguard": case "maxspirit": {
      const type = name === "maxmove" ? 1 : name === "maxguard" ? 2 : 3;
      return (p) => !!p.mx && inRange((p.mm || []).find((x) => x[0] === type)?.[1] ?? 0, r);
    }
    default: return NONE; // distance: from where you are, which isn't shared
  }
}

function typeIndex(s, ctx) {
  const i = ctx.types.indexOf(s);
  return i > 0 ? i : null;
}

function moveType(id, ctx) {
  return ctx.moves[id]?.[1] ?? 0;
}

/** Species names and nicknames that start with [t]; also words after a non-letter ("Ho-Oh" -> "oh"). */
export function nameMatches(p, t, ctx) {
  if (p.n && p.n.toLowerCase().startsWith(t)) return true;
  const species = (ctx.species[p.d] || "#" + p.d).toLowerCase();
  if (species.startsWith(t) || species.replace(/ /g, "").startsWith(t)) return true;
  return species.split(/[^\p{L}\p{N}]+/u).slice(1).some((w) => w.length > 0 && w.startsWith(t));
}

/** +name: every Pokémon in the same family as a species or nickname starting with [t]. */
function family(t, ctx) {
  if (t === "") return () => true;
  const cache = new Map();
  return (p) => {
    let hit = cache.get(p.fm);
    if (hit === undefined) {
      hit = (ctx.familyNames.get(p.fm) || []).some((n) => n.startsWith(t) || n.replace(/ /g, "").startsWith(t));
      cache.set(p.fm, hit);
    }
    return hit || nameMatches(p, t, ctx);
  };
}

/** @type, @move, @special, with an optional slot digit: 1 fast, 2 charged, 3 second charged. */
function moves(t, ctx) {
  let rest = t;
  const first = rest[0];
  const slot = first >= "1" && first <= "4" ? Number(first) : null;
  if (slot !== null) rest = rest.substring(1).trim();
  const picked = (p) => {
    const m = p.m;
    if (!m) return [];
    const all = slot === 1 ? [[m[0], 0]] : slot === 2 ? [[m[1], 1]] : slot === 3 ? [[m[2], 2]] : slot === 4 ? [] : [[m[0], 0], [m[1], 1], [m[2], 2]];
    return all.filter((x) => x[0] !== 0);
  };
  const type = typeIndex(rest, ctx);
  if (rest === "") return (p) => picked(p).length > 0;
  if (type !== null) return (p) => picked(p).some(([id]) => moveType(id, ctx) === type);
  if (rest === "special") return (p) => picked(p).some(([, s]) => ((p.sp || 0) & (1 << s)) !== 0);
  if (rest === "weather") return NONE;
  return (p) => picked(p).some(([id]) => (ctx.moves[id]?.[0] || "").toLowerCase().startsWith(rest));
}

/** #: any tag; #name: a tag whose name starts with it. */
function tag(t) {
  if (t === "") return (p) => (p.tg || []).length > 0;
  return (p) => (p.tg || []).some((n) => n.toLowerCase().startsWith(t));
}
