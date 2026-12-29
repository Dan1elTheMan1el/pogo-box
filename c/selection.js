// A search for the game's storage that finds hand-picked Pokémon and nothing else. A port of the app's
// core/SelectionSearch.kt, working on the shared payload: what wasn't shared is never relied on.
//
// The game can't search by id, and its ORs group inside ANDs, so everything else is ruled out instead: by what all
// the picks share ("shiny", "25", "hp60,hp64"), then one stray at a time, by an OR with a trait of every pick that
// the stray lacks ("!cp764,xxl,4attack").

import { hasFlag, matcher } from "./search.js";

/** The game cuts a pasted search off after this many characters. */
export const GAME_LIMIT = 5000;
/** Up to here a search is left as clear as it is; longer ones get squeezed. */
const LONG = 300;
const MAX_CLAUSES = 400;
/** Strays looked at before settling on the next part, so it rules out as many as it can. */
const LOOK = 8;
const LAST_TIER = 4;
const DAY = 86_400_000;
/** Copying and pasting takes a moment, and a Pokémon can turn a day older meanwhile. */
const SOON = 3 / 24;
const MOMENT = 5 / 1440;

/**
 * { text, others, alike, today, needs }: [others] outside the selection are found too, [alike] of them can't be told
 * from a pick by any search. [today]: only right for a few hours. [needs]: how long an exact search would have to be,
 * when that's more than the game takes.
 */
export function selectionSearch(picked, ctx, limit = GAME_LIMIT) {
  if (!picked.length) return { text: "", others: 0, alike: 0, today: false, needs: 0 };
  const chosen = new Set(picked);
  const rest = ctx.data.p.filter((p) => !chosen.has(p));
  const build = (strays, base, way, room) => new Builder(picked, strays, ctx, base, rest).build(way, room);
  // Species and CP first: clear to read, and still right when more are caught.
  const dex = new NumberList("", picked, (p) => p.d);
  const cp = new NumberList("cp", picked, (p) => p.cp);
  const named = (room) => build(rest.filter((p) => dex.has(p) && cp.has(p)), [dex, cp], "facts", room);
  const shortest = (room) => build(rest, [], "short", room);

  const first = named(limit);
  // For a big group what they share says it better: "shiny&xxl" instead of a hundred CPs.
  const shared = build(rest, [], "shared", Infinity);
  const good = shared.others < first.others || (shared.others === first.others && shared.text && shared.text.length < first.text.length) ? shared : first;
  // Nearly everything picked: it's shorter to say what to leave out.
  const most = good.text.length > LONG && rest.length < picked.length;
  if (good.others === good.alike && good.text.length <= limit && !most) return good;
  const short = shortest(Infinity);
  const best = short.others < good.others || (short.others === good.others && short.text.length < good.text.length) ? short : good;
  if (best.others === best.alike && best.text.length <= limit) return best;
  const fits = [good, short, shortest(limit), first].filter((r) => r.text.length <= limit).sort((a, b) => a.others - b.others)[0];
  return { ...(fits || { text: "", others: rest.length, today: false }), alike: 0, needs: best.text.length };
}

// ---- small sets of positions ----

class Bits {
  constructor(n, words) { this.n = n; this.w = words || new Uint32Array((n + 31) >> 5); }
  static all(n) { const b = new Bits(n); for (let i = 0; i < n; i++) b.set(i); return b; }
  set(i) { this.w[i >> 5] |= 1 << (i & 31); }
  get(i) { return (this.w[i >> 5] >>> (i & 31)) & 1; }
  clear() { this.w.fill(0); }
  copy() { return new Bits(this.n, this.w.slice()); }
  and(o) { for (let i = 0; i < this.w.length; i++) this.w[i] &= o.w[i]; return this; }
  andNot(o) { for (let i = 0; i < this.w.length; i++) this.w[i] &= ~o.w[i]; return this; }
  get empty() { return this.w.every((x) => x === 0); }
  get size() { let n = 0; for (const x of this.w) n += ones(x); return n; }
  each(use) { for (let i = 0; i < this.w.length; i++) { let x = this.w[i]; while (x) { const b = 31 - Math.clz32(x & -x); use(i * 32 + b); x &= x - 1; } } }
  static common(a, b) { let n = 0; for (let i = 0; i < a.w.length; i++) n += ones(a.w[i] & b.w[i]); return n; }
}
function ones(x) { x -= (x >>> 1) & 0x55555555; x = (x & 0x33333333) + ((x >>> 2) & 0x33333333); return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24; }

/** Who a word is certainly true for and certainly false for, by position in a list. */
function answers(list, test) {
  const yes = new Bits(list.length), no = new Bits(list.length);
  list.forEach((p, i) => { const a = test(p); if (a === true) yes.set(i); else if (a === false) no.set(i); });
  return { yes, no };
}

function spansOf(values) {
  const out = [];
  for (const v of [...new Set(values)].sort((a, b) => a - b)) {
    const last = out[out.length - 1];
    if (last && last[1] + 1 === v) last[1] = v; else out.push([v, v]);
  }
  return out;
}
const spansText = (spans, prefix) => spans.map(([a, b]) => (a === b ? `${prefix}${a}` : `${prefix}${a}-${b}`)).join(",");

/** The picks' values of a number the game can search by, as ranges: "cp12,cp40-42". */
class NumberList {
  constructor(prefix, picked, of, spans = spansOf(picked.map(of))) { this.prefix = prefix; this.of = of; this.spans = spans; }
  get text() { return spansText(this.spans, this.prefix); }
  has(p) { const v = this.of(p); return this.spans.some((s) => v >= s[0] && v <= s[1]); }
  copy() { return new NumberList(this.prefix, [], this.of, this.spans.map((s) => [...s])); }
  /** Joins neighbouring ranges wherever nothing in [blocked] lies between them. */
  squeeze(blocked) {
    const stops = [...blocked];
    const out = [];
    for (const s of this.spans) {
      const last = out[out.length - 1];
      if (!last || stops.some((v) => v > last[1] && v < s[0])) out.push([...s]); else last[1] = s[1];
    }
    this.spans = out;
  }
}

class Builder {
  constructor(picked, strays, ctx, base, rest) {
    Object.assign(this, { picked, strays, ctx, rest });
    this.base = base.map((b) => b.copy());
    this.words = words(picked, strays, ctx);
    this.picks = []; this.others = []; this.numbers = new Map();
    this.inside = Bits.all(strays.length);
    this.hopeless = new Bits(strays.length);
    this.chosen = [];
  }
  ofPicks(w) { return (this.picks[w] ??= answers(this.picked, this.words[w].test)); }
  ofStrays(w) { return (this.others[w] ??= answers(this.strays, this.words[w].test)); }
  text() { return [...this.base, ...this.chosen].map((c) => c.text).join("&"); }

  build(way, room) {
    if (way === "short") this.shortest(room); else this.factsFirst(way === "facts", room);
    this.prune();
    if (this.text().length > LONG) { this.squeeze(); this.prune(); }
    return {
      text: this.text(), others: this.inside.size, alike: this.hopeless.copy().and(this.inside).size,
      today: this.chosen.some((c) => c.text.includes("age")), needs: 0,
    };
  }

  factsFirst(oneByOne, room) {
    let left = room - this.text().length;
    for (let tier = 1; tier <= LAST_TIER && !this.inside.empty; tier++) {
      const shared = this.shared(tier);
      this.hopeless.clear();
      const spoiled = new Set();
      while (this.chosen.length < MAX_CLAUSES && !this.inside.empty) {
        const best = pick(shared.filter((c) => c.text.length < left), (c) => this.gain(c.out), (a, b) => b.tier - a.tier || b.text.length - a.text.length);
        if (best && this.gain(best.out) > 0) { this.take(best); left -= best.text.length + 1; continue; }
        if (!oneByOne) break;
        const next = pick(this.nextOnes(tier, spoiled).filter((c) => c.text.length < left), (c) => this.gain(c.out));
        if (!next) break;
        if (this.holds(next.text)) { this.take(next); left -= next.text.length + 1; } else spoiled.add(next.text);
      }
    }
  }

  shortest(room) {
    let left = room;
    const shared = [...this.shared(1), ...this.shared(2)];
    for (let tier = 2; tier <= LAST_TIER; tier++) {
      this.hopeless.clear();
      const spoiled = new Set();
      while (this.chosen.length < MAX_CLAUSES && !this.inside.empty) {
        const some = [...shared, ...this.nextOnes(tier, spoiled)].filter((c) => c.text.length < left && !spoiled.has(c.text) && this.gain(c.out) > 0);
        const next = pick(some, (c) => this.gain(c.out) / (c.text.length + 1));
        if (!next) break;
        if (this.holds(next.text)) { this.take(next); left -= next.text.length + 1; } else spoiled.add(next.text);
      }
    }
  }

  /** Parts that rule out the next few strays, one each. Notes strays that can't be. */
  nextOnes(tier, spoiled) {
    const out = [];
    for (let s = 0; s < this.strays.length && out.length < LOOK; s++) {
      if (!this.inside.get(s) || this.hopeless.get(s)) continue;
      const c = this.without(s, tier);
      if (c && !spoiled.has(c.text)) out.push(c); else this.hopeless.set(s);
    }
    return out;
  }

  times() { const t = new Int32Array(this.strays.length); for (const c of this.chosen) c.out.each((i) => t[i]++); return t; }

  /** Later parts can make an earlier one unnecessary. */
  prune() {
    const times = this.times();
    for (const c of [...this.chosen].sort((a, b) => b.text.length - a.text.length)) {
      let needed = false;
      c.out.each((i) => { if (times[i] === 1) needed = true; });
      if (!needed) { this.chosen.splice(this.chosen.indexOf(c), 1); c.out.each((i) => times[i]--); }
    }
  }

  /** Turns lists like "cp12,cp19,cp31" into "cp12-31" where the other parts already rule out everyone in between. */
  squeeze() {
    for (const c of this.chosen) {
      if (!c.list) continue;
      const times = this.times();
      const only = new Set();
      c.out.each((i) => { if (times[i] === 1) only.add(c.list.of(this.strays[i])); });
      c.list.squeeze(only);
      c.text = c.list.text;
      c.out = answers(this.strays, (p) => c.list.has(p)).no;
    }
    if (this.base.length !== 2) return;
    const [dex, cp] = this.base;
    const left = this.rest.filter((p) => dex.has(p) !== cp.has(p) && !this.chosen.some((c) => c.rulesOut(p)));
    cp.squeeze(new Set(left.filter((p) => dex.has(p)).map((p) => p.cp)));
    // With wider CPs, a species in between can matter that didn't before.
    dex.squeeze(new Set(this.rest.filter((p) => cp.has(p) && !dex.has(p) && !this.chosen.some((c) => c.rulesOut(p))).map((p) => p.d)));
  }

  gain(out) { return Bits.common(out, this.inside); }
  take(c) { this.chosen.push(c); this.inside.andNot(c.out); }
  /** The page's own search must agree that every pick fits. */
  holds(text) { return this.picked.every(matcher(text, this.ctx)); }

  /** Everything all the picks have, or all lack, or have one of a few values of. */
  shared(tier) {
    const out = [];
    const add = (text, ruledOut, rulesOut, list = null) => { if (!ruledOut.empty && this.holds(text)) out.push({ text, out: ruledOut, tier, list, rulesOut }); };
    this.words.forEach((word, w) => {
      if (word.tier !== tier) return;
      const { yes, no } = this.ofPicks(w);
      if (yes.size === this.picked.length) add(word.text, this.ofStrays(w).no, (p) => word.test(p) === false);
      else if (no.size === this.picked.length) add("!" + word.text, this.ofStrays(w).yes, (p) => word.test(p) === true);
    });
    const oneOf = (of, text) => {
      if (tier !== 1) return;
      const values = this.picked.map(of);
      if (values.some((v) => v === null)) return;
      const set = new Set(values);
      const fits = (p) => { const v = of(p); return v === null ? null : set.has(v); };
      add(text([...set].sort((a, b) => a - b)), answers(this.strays, fits).no, (p) => fits(p) === false);
    };
    const numbers = (prefix, of) => { const list = new NumberList(prefix, this.picked, of); add(list.text, answers(this.strays, (p) => list.has(p)).no, (p) => !list.has(p), list); };
    if (!this.base.length && tier === 2) { numbers("", (p) => p.d); numbers("cp", (p) => p.cp); }
    if (tier === (this.base.length ? 1 : 2)) numbers("hp", (p) => p.hp);
    oneOf(stars, (l) => l.map((n) => `${n}*`).join(","));
    ["attack", "defense", "hp"].forEach((name, slot) => oneOf((p) => bucket(p, slot), (l) => l.map((n) => n + name).join(",")));
    oneOf(year, (l) => spansText(spansOf(l), "year"));
    return out;
  }

  /** "!cp764": everyone with another CP. */
  not(name, of, value) {
    const text = `!${name}${value}`;
    if (!this.numbers.has(text)) {
      const other = (p) => of(p) !== value;
      this.numbers.set(text, { text, tier: 1, covers: answers(this.picked, other).yes, out: answers(this.strays, other).no, isNot: (p) => !other(p) });
    }
    return this.numbers.get(text);
  }

  /** Rules out stray [s]: an OR of things it isn't, so that every pick is at least one of them. Null if a pick can't be told apart. */
  without(s, tier) {
    const stray = this.strays[s];
    const parts = [this.not("cp", (p) => p.cp, stray.cp), this.not("hp", (p) => p.hp, stray.hp), this.not("", (p) => p.d, stray.d)];
    this.words.forEach((word, w) => {
      if (word.tier > tier) return;
      const o = this.ofStrays(w);
      if (o.no.get(s)) parts.push({ text: word.text, tier: word.tier, covers: this.ofPicks(w).yes, out: o.no, isNot: (p) => word.test(p) === false });
      else if (o.yes.get(s)) parts.push({ text: "!" + word.text, tier: word.tier, covers: this.ofPicks(w).no, out: o.yes, isNot: (p) => word.test(p) === true });
    });
    if (tier >= 4) for (const [text, fits] of this.ages(stray)) parts.push({ text, tier: 4, covers: answers(this.picked, fits).yes, out: answers(this.strays, fits).no, isNot: (p) => fits(p) === false });

    const open = Bits.all(this.picked.length);
    const used = [];
    while (!open.empty) {
      const best = pick(parts, (p) => Bits.common(p.covers, open), (a, b) => b.tier - a.tier || b.text.length - a.text.length);
      if (!Bits.common(best.covers, open)) return null;
      open.andNot(best.covers);
      used.push(best);
    }
    const out = used[0].out.copy();
    used.forEach((u) => out.and(u.out));
    return { text: used.map((u) => u.text).join(","), out, tier, list: null, rulesOut: (p) => used.every((u) => u.isNot(p)) };
  }

  /** Older than [stray], and newer than it, in whole days, with the line drawn close to the picks. */
  ages(stray) {
    const age = (p) => (p.dt ? (this.ctx.now - p.dt) / DAY : null);
    const here = age(stray);
    if (here === null) return [];
    const picks = this.picked.map(age).filter((a) => a !== null);
    /** At least [days] old, now and for the next hours. */
    const reached = (p, days) => { const a = age(p); return a === null ? null : a >= days + MOMENT ? true : a < days - SOON ? false : null; };
    const out = [];
    const lowest = Math.ceil(here + SOON);
    const older = picks.filter((a) => a >= lowest + MOMENT);
    if (older.length) { const days = Math.floor(Math.min(...older) - MOMENT); out.push([`age${days}-`, (p) => reached(p, days)]); }
    const highest = Math.floor(here - MOMENT);
    const newer = picks.filter((a) => a < highest - SOON);
    if (newer.length) {
      const days = Math.ceil(Math.max(...newer) + SOON);
      if (days >= 1) out.push([days === 1 ? "age0" : `age-${days - 1}`, (p) => { const r = reached(p, days); return r === null ? null : !r; }]);
    }
    return out;
  }
}

/** The highest [value]; [then] says which of two equals is better (more than 0 for the first). */
function pick(list, value, then) {
  let best = null, most = -Infinity;
  for (const x of list) { const v = value(x); if (v > most || (v === most && then && then(x, best) > 0)) { best = x; most = v; } }
  return best;
}

// ---- the game's words ----

function stars(p) {
  if (!p.iv) return null;
  const sum = p.iv[0] + p.iv[1] + p.iv[2];
  return sum <= 22 ? 0 : sum <= 29 ? 1 : sum <= 36 ? 2 : sum <= 44 ? 3 : 4;
}
function bucket(p, slot) {
  if (!p.iv) return null;
  const iv = p.iv[slot];
  return iv === 0 ? 0 : iv <= 5 ? 1 : iv <= 10 ? 2 : iv <= 14 ? 3 : 4;
}
/** Unknown around New Year, where it depends on the time zone. */
function year(p) {
  if (!p.dt) return null;
  const y = new Date(p.dt - DAY).getFullYear();
  return y === new Date(p.dt + DAY).getFullYear() ? y : null;
}

/** One search word each: [test] is true, false, or null where the game's own answer isn't certain. Lower tiers are tried first. */
function words(picked, strays, ctx) {
  const { data, types } = ctx;
  const has = (f) => data.fields.includes(f);
  const out = [];
  const word = (text, test, tier = 1) => out.push({ text, tier, test });
  word("shiny", (p) => !!p.s); word("shadow", (p) => p.a === 1); word("lucky", (p) => !!p.lk); word("purified", (p) => p.a === 2);
  if (has("trade")) word("traded", (p) => !!p.tr);
  ["male", "female", "genderunknown"].forEach((name, i) => word(name, (p) => (p.g ? p.g === i + 1 : null)));
  if (has("size")) for (const [name, size] of [["xxs", 1], ["xs", 2], ["xl", 4], ["xxl", 5]]) word(name, (p) => (p.sz ? p.sz === size : null));
  if (has("iv")) for (let n = 0; n <= 4; n++) {
    word(`${n}*`, (p) => stars(p) === n);
    ["attack", "defense", "hp"].forEach((name, slot) => word(n + name, (p) => bucket(p, slot) === n));
  }
  // Where only the form's name says so, what the game thinks isn't certain; the clones are.
  word("costume", (p) => (p.c || p.fl === "Copy 2019" ? true : hasFlag(p, "costume", ctx) ? null : plain(p) ? false : null));
  if (has("bg")) {
    word("background", (p) => !!p.bg);
    word("specialbackground", (p) => (p.bg ? data.backgrounds?.[p.bg]?.[1] === 1 : false));
  }
  word("buddy5", (p) => !!p.bb);
  if (has("mega")) word("mega1-", (p) => (p.ml || 0) > 0);
  if (has("max")) for (const [name, mode] of [["dynamax", 1], ["gigantamax", 2]]) word(name, (p) => (!p.mx ? false : p.mx > 2 ? null : p.mx === mode && (p.mm || []).some((m) => m[1] > 0)));
  if (has("caught")) for (const y of [...new Set([...picked, ...strays].map(year))].filter((y) => y !== null).sort()) word(`year${y}`, (p) => { const at = year(p); return at === null ? null : at === y; });

  // Things that change, or that read worse.
  word("favorite", (p) => !!p.fv, 2);
  word("candyxl", (p) => (p.lv > 41 ? true : p.lv <= 40 ? false : p.bb ? null : true), 2);
  if (has("tags")) word("#", (p) => !!p.tg?.length, 2);
  for (const r of ["alola", "galar", "hisui", "paldea"]) word(r, (p) => (p.rg === r ? true : plain(p) ? false : null), 2);
  for (let t = 1; t < types.length; t++) {
    word(types[t], (p) => (p.t ? p.t.includes(t) : null), 2);
    // By type, moves can't be misspelled.
    if (has("moves")) for (let slot = 1; slot <= 3; slot++) word(`@${slot}${types[t]}`, (p) => {
      const move = p.m?.[slot - 1];
      if (!move) return slot === 3 ? false : null;
      const type = data.moves[move]?.[1];
      return type ? type === t : null;
    }, 2);
  }
  if (has("moves")) {
    const of = (p) => (p.m || []).filter((m) => m).map((m) => moveWord(data.moves[m]?.[0], types));
    for (const name of [...new Set([...picked, ...strays.slice(0, 200)].flatMap(of))].filter((n) => n).sort()) word("@" + name, (p) => {
      const known = of(p);
      return known.some((n) => n?.startsWith(name)) ? true : known.includes(null) ? null : false;
    }, 3);
  }
  return out;
}

/** No form, the normal one, or a regional one: nothing that could be a costume. */
const plain = (p) => !p.fl || /^(Normal|Alolan|Galarian|Hisuian|Paldean|Shadow|Purified)$/.test(p.fl);

/** A move's name as the game searches it, or null where the game may write it differently. */
function moveWord(name, types) {
  if (!name || !/^[A-Za-z ]+$/.test(name) || ODD_MOVES.test(name)) return null;
  const n = name.toLowerCase();
  return types.includes(n) ? null : n;
}
const ODD_MOVES = /^(hidden power|weather ball|techno blast|lock on|mud slap|power up|x scissor|v create|natures|future ?sight|vice grip|super ?power|wrap|aura wheel|gulp missile|multi attack|pyro ?ball|feint attack|double iron|move )|plus|blastoise$/i;
