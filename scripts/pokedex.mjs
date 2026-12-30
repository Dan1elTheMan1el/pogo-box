// What the app's Pokédex lists: which forms, costumes, Megas, Shadows and Max Pokémon there are, and which Pokémon
// come with which background. No one source has everything, so what counts as out is what any of them says is:
//  - PvPoke: species that can battle, Megas and Shadows.
//  - DialgaDex's data: every species and form, also those that can't battle.
//  - ScrapedDuck's events: Dynamax and Gigantamax Pokémon as their Max Battles start.
//  - WatWowMap's Masterfile and pictures: the numbers and codes of forms and costumes. One counts once it has a picture.
//  - poke-hub.fr and backgrounds.json: Pokémon by background. costumes.mjs: what costumes are called.
// All of it was checked against Bulbapedia's dated lists on Dec 29, 2026, by hand: it refuses requests from GitHub.

import { NEVER_OUT, eventLabel, wornLabel } from "./costumes.mjs";
import { KNOWN, match, resolver } from "./backgrounds.mjs";

// Out by Dec 29, 2026, for when a source is down. A number, or [number, region] where only that form is.
const DYNAMAX = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 25, 26, [27, "Alolan"], [28, "Alolan"], 58, 59, 63, 64, 65, 66, 67, 68, 92, 93, 94, 98, 99,
  106, 107, 111, 112, 113, 125, 126, 129, 130, 133, 134, 135, 136, 138, 139, 140, 141, 144, 145, 146, 163, 164, 196, 197, 213, 215, 237, 242,
  243, 244, 245, 249, 250, 280, 281, 282, 302, 320, 321, 328, 329, 330, 349, 350, 363, 364, 365, 374, 375, 376, 377, 378, 379, 380, 381, 415, 416, 461,
  464, 466, 467, 470, 471, 475, 480, 481, 482, 483, 484, 519, 520, 521, 524, 525, 526, 527, 528, 529, 530, 546, 547, 554, 555, 568, 569, 615, 633, 634, 635,
  677, 678, 686, 687, 700, 761, 762, 763, 766, 780, 808, 809, 810, 811, 812, 813, 814, 815, 816, 817, 818, 819, 820, 821, 822, 823, 831, 832, 849, 850,
  851, 856, 857, 858, 870, 884, 891, 892, 895];
const GIGANTAMAX = [3, 6, 9, 12, 25, 52, 68, 94, 99, 131, 143, 569, 812, 815, 818, 849, 861, 884];
const RELEASED = [132, 292, 665, 789, 790], SHADOW = [755];
/** Announced, by day. */
const SPECIES_ON = { 746: "2027-01-19", 772: "2027-02-19", 773: "2027-02-19" }, DYNAMAX_ON = { 79: "2027-01-11", 80: "2027-01-11", 199: "2027-01-11", 747: "2027-01-18", 748: "2027-01-18" };
/** In an earlier copy by mistake: Lapras only comes as Gigantamax. */
const NOT_DYNAMAX = new Set([131]);
/** Has a picture, but its day hasn't come. */
const LATER = { PIKACHU_ANNIVERSARY_2026_THAILAND_01: "2027-02-13", MINIOR_ORANGE: "2027-05-03", MINIOR_INDIGO: "2027-05-03", MINIOR_VIOLET: "2027-05-03" };

/** Forms a Pokémon only takes on in battle, duplicates, and ones that aren't out: not something to collect. */
const SKIP = /_ZEN$|_BLADE$|^XERNEAS_|_METEOR(_|$)|_BUSTED$|_GULPING$|_GORGING$|_HANGRY$|_ETERNAMAX$|_SCHOOL$|^ZYGARDE_COMPLETE_/;
/** Event forms that aren't marked as costumes: clones, and anything named after a year. */
const EVENT = /_COPY_2019$|_20\d\d(_|$)/;
const REGIONS = { Alola: "Alolan", Galar: "Galarian", Hisui: "Hisuian", Paldea: "Paldean" };

/** What a form is called next to its species' name. */
function label(name, species) {
  if (species === "Unown") return { "Exclamation Point": "!", "Question Mark": "?" }[name] ?? name;
  if (/^\d+$/.test(name)) return `Pattern ${+name || 1}`;
  const s = (REGIONS[name] ?? name).replace(/ (Forme|Form|Style|Pattern|Mode|Core|Variety|Standard)$/, "").replace(species, "").trim();
  return s === "S" ? "Apex" : s || name;
}

/** Everything in Max Battles that has started, as [kind, "Alolan Sandshrew"]. */
function maxBattles(events, now) {
  return events.filter((e) => /^max-/.test(e.eventType) && (!e.start || Date.parse(e.start) <= now))
    .flatMap((e) => { const m = e.name.match(/(Dynamax|Gigantamax) (.+?) (during|Max Battle|in Max)/); return m ? [[m[1], m[2]]] : []; });
}

/** "LC_2023_LONDON_GOFEST_001" -> "London GO Fest 2023", as the app's BackgroundNames does it. */
const PLACES = {"GOFEST": "GO Fest", "GOTOUR": "GO Tour", "GOWA": "GO Wild Area", "CITYSAFARI": "City Safari", "SAFARI": "Safari", "AIRADVENTURES": "Air Adventures", "ROADTRIP": "Road Trip", "WCS": "World Championships", "NYC": "New York City", "LASVEGAS": "Las Vegas", "S24": "Season 24", "NT": "NT", "CR": "CR", "SEP": "September", "SG": "Singapore", "TW": "Taiwan", "MY": "Malaysia", "PH": "Philippines", "LOSANGELES": "Los Angeles", "MEXICOCITY": "Mexico City", "HONGKONG": "Hong Kong", "SAOPAULO": "São Paulo", "JERSEYCITY": "Jersey City", "NEWTAIPEICITY": "New Taipei City", "TAIPEICITY": "Taipei City", "SANFRANCISCO": "San Francisco", "RIODEJANEIRO": "Rio de Janeiro", "RDJ": "Rio de Janeiro", "BUENOSAIRES": "Buenos Aires", "POKELID": "Poké Lid", "MLB": "MLB", "NFL": "NFL", "NPB": "NPB", "FC": "FC", "KR": "Korea", "JP": "Japan", "BR": "Brazil", "ID": "Indonesia", "EMEA": "EMEA", "TPC30": "TPC 30th", "CON2025": "Con 2025", "GG2026": "GG 2026", "9THANNIVERSARY": "9th Anniversary", "10ANI2026": "10th Anniversary 2026", "S18": "Season 18", "DECEMBERCDRECAP": "December Community Day Recap", "COMMUNITYDAY": "Community Day", "DD": "Dual Destiny", "REGI": "Regi", "NO": "", "GLOBAL": "Global", "ULTRA": "Ultra", "WORMHOLE": "Wormhole"};
function backgroundLabel(proto) {
  const tokens = proto.replace(/^LC_/, "").replaceAll("SPECIALBACKGROUND_", "").replaceAll("SPECIAL_BACKGROUND_", "").split("_").flatMap((t) => {
    if (t in PLACES) return [t];
    const m = t.match(/^([A-Z]+)(20\d\d)$/);
    return m ? [m[1], m[2]] : /^SEASON./.test(t) ? ["SEASON", t.slice(6)] : [t];
  }).filter(Boolean);
  const year = (t) => /^20\d\d$/.test(t), words = [];
  tokens.filter((t) => !year(t)).forEach((t, i) => {
    if (/^\d{2,}$/.test(t)) { if (+t > 1 || i === 0) words.push(String(+t)); }
    else if (t in PLACES) { if (PLACES[t]) words.push(PLACES[t]); }
    else words.push(t[0].toUpperCase() + t.slice(1).toLowerCase());
  });
  return [...words, ...tokens.filter(year)].join(" ") || proto;
}

export function pokedex({ pvpoke, master, pictures, events, before, dialga = [], hub = null, now = Date.now() }) {
  /** Numbers whose day has come. */
  const since = (list) => Object.keys(list).filter((n) => Date.parse(list[n]) <= now).map(Number);
  // DialgaDex by species: form code -> out or not. All of them "not" for one that's out elsewhere means it's behind.
  const others = new Map();
  for (const x of dialga) others.set(x.id, [...(others.get(x.id) ?? []), [x.form.toUpperCase().replace(/ /g, "_"), x.released !== false]]);
  const isOut = new Set([...RELEASED, ...since(SPECIES_ON), ...[...others].filter(([, f]) => f.some((x) => x[1])).map(([d]) => d), ...(before?.species ?? []).map((s) => s.d)]);
  /** Known elsewhere, and only as not out yet. */
  const held = (dex, proto) => { const f = others.get(dex) ?? []; return f.some((x) => x[1]) && f.some(([code, o]) => !o && proto.endsWith("_" + code)); };
  const pics = new Set(pictures.pokemon.map((p) => p.replace(/\.\w+$/, "")));
  const list = pvpoke.pokemon, out = (p) => p.released !== false, tagged = (p, t) => p.tags?.includes(t);
  const plain = list.filter((p) => !tagged(p, "shadow") && !tagged(p, "mega"));
  const byId = new Map(plain.map((p) => [p.speciesId, p]));
  const region = (p) => p.speciesName.match(/\((Alolan|Galarian|Hisuian|Paldean)\)/)?.[1] ?? null;

  // Max Pokémon by number, each with the region it comes in (null = the usual one), and what they evolve into.
  const max = (kind, start, old) => {
    const found = new Map(start.map((x) => (Array.isArray(x) ? x : [x, null])));
    const add = (dex, r) => { if (!found.has(dex)) found.set(dex, r); };
    for (const [k, name] of maxBattles(events, now)) {
      if (k !== kind) continue;
      const m = name.match(/^(Alolan|Galarian|Hisuian|Paldean) (.+)$/), species = m ? m[2] : name;
      const p = plain.find((q) => q.speciesName.replace(/ \(.*/, "") === species && region(q) === (m ? m[1] : null));
      if (!p) continue;
      add(p.dex, region(p));
      // Dynamax Pokémon stay Dynamax when they evolve; Gigantamax ones are caught that way.
      if (kind !== "Dynamax") continue;
      const queue = [...(p.family?.evolutions ?? [])];
      while (queue.length) { const e = byId.get(queue.shift()); if (e && out(e)) { add(e.dex, region(e)); queue.push(...(e.family?.evolutions ?? [])); } }
    }
    for (const d of kind === "Dynamax" ? since(DYNAMAX_ON) : []) add(d, null);
    for (const s of before?.species ?? []) if (s[old] && !(kind === "Dynamax" && NOT_DYNAMAX.has(s.d))) add(s.d, s[old] === 1 ? null : s.f?.find((f) => f[0] === s[old])?.[1] ?? null);
    return found;
  };
  const dynamax = max("Dynamax", DYNAMAX, "x"), gigantamax = max("Gigantamax", GIGANTAMAX, "g");

  const shadowsOut = new Set(SHADOW);
  /** Costume numbers seen on each species, and the forms they were on. */
  const wornBy = new Map();
  for (const p of pics) {
    const c = p.match(/^(\d+)_(?:f(\d+)_)?c(\d+)(?:_s)?$/);
    if (!c || NEVER_OUT.has(`${c[1]}_${c[3]}`)) continue;
    if (!wornBy.has(+c[1])) wornBy.set(+c[1], new Map());
    const forms = wornBy.get(+c[1]);
    forms.set(+c[3], [...new Set([...(forms.get(+c[3]) ?? []), +(c[2] ?? 0)])].sort((a, b) => a - b));
  }

  const species = [];
  for (const dex of [...new Set([...plain.filter(out).map((p) => p.dex), ...isOut])].sort((a, b) => a - b)) {
    const m = master.pokemon[dex];
    if (!m) continue;
    const forms = [], costumes = [];
    for (const f of Object.values(m.forms ?? {})) {
      if (!f.form || f.form === m.defaultFormId || ["Normal", "Shadow", "Purified"].includes(f.name) || SKIP.test(f.proto) || !pics.has(`${dex}_f${f.form}`)) continue;
      if (LATER[f.proto] && Date.parse(LATER[f.proto]) > now) continue;
      const name = label(f.name, m.name);
      if (f.isCostume || EVENT.test(f.proto)) costumes.push([f.form, eventLabel(f.proto, f.name)]);
      else if (held(dex, f.proto)) continue;
      else if (!forms.some((x) => x[1] === name)) forms.push([f.form, name]);
    }
    // [costume, name, form when it's only on that one], and the other forms it also comes on.
    const worn = [], sizes = [];
    for (const [c, on] of [...(wornBy.get(dex) ?? [])].sort((a, b) => a[0] - b[0])) {
      const name = wornLabel(c, dex, master.costumes[c]?.name);
      worn.push(on[0] ? [c, name, on[0]] : [c, name]);
      for (const f of on.slice(1)) sizes.push([c, `${name}, ${label(m.forms[f].name, m.name)}`, f]);
    }
    const base = m.forms?.[m.defaultFormId];
    const mega = [1, 2, 3, 4].filter((e) => pics.has(`${dex}_e${e}`));
    const megas = list.some((p) => p.dex === dex && tagged(p, "mega") && out(p)) ? (mega.includes(2) ? mega.filter((e) => e !== 1) : mega) : [];
    /** 1 for the usual form, or the number of the only form it comes in. */
    const as = (r) => (r === null ? 1 : forms.find((f) => f[1] === r)?.[0] ?? 1);
    const shadows = list.filter((p) => p.dex === dex && tagged(p, "shadow") && out(p)).map(region);
    if (!shadows.length && shadowsOut.has(dex)) shadows.push(null);
    species.push({
      d: dex, n: m.name,
      // Where no form is the plain one (Unown, Vivillon), what the first one is called and its number.
      ...(forms.length && base && base.name !== "Normal" ? { b: label(base.name, m.name), i: base.form } : {}),
      ...(forms.length ? { f: forms } : {}), ...(worn.length ? { c: worn } : {}), ...(sizes.length ? { k: sizes } : {}),
      ...(costumes.length ? { e: costumes } : {}), ...(megas.length ? { m: megas } : {}),
      ...(shadows.length ? { s: as(shadows.includes(null) ? null : shadows[0]) } : {}), ...(m.misc?.tradable ? { t: 1 } : {}),
      ...(dynamax.has(dex) ? { x: as(dynamax.get(dex)) } : {}), ...(gigantamax.has(dex) ? { g: 1 } : {}),
    });
  }
  // A background is only listed with the Pokémon it comes with. Known ones, plus what poke-hub.fr has added since.
  const drawn = new Set((pictures.background ?? []).map((p) => p.replace(/\.\w+$/, "")));
  const cards = new Map(Object.values(master.locationCards ?? {}).map((c) => [c.id, c]));
  const read = resolver(master.pokemon, (dex) => wornBy.get(dex) ?? new Map()), slugs = new Map((hub ?? []).map((h) => [h.slug, h]));
  const free = [...slugs.keys()].filter((s) => !Object.values(KNOWN.hub).includes(s));
  const old = new Map((before?.backgrounds ?? []).filter((b) => b.length > 3).map((b) => [b[0], [b[1], before.sets[b[3]]]]));
  const listed = new Map(species.map((s) => [s.d, new Set([...(s.f ?? []), ...(s.e ?? [])].map((x) => x[0]))]));
  const short = ([d, f, c]) => (c ? [d, f, c] : f ? [d, f] : d), long = (x) => (Array.isArray(x) ? [x[0], x[1] ?? 0, x[2] ?? 0] : [x, 0, 0]);
  const sets = new Map(), backgrounds = [], unread = new Set();
  for (const id of new Set([...drawn].map(Number).filter((n) => cards.has(n) || KNOWN.names[n]))) {
    if (KNOWN.same[id]) continue;
    const card = cards.get(id), page = slugs.get(KNOWN.hub[id] ?? (card && !KNOWN.names[id] ? match(card, free) : null));
    const come = new Map();
    const add = (x) => { const [d, f, c] = long(x); if (listed.has(d)) { const y = [d, listed.get(d).has(f) ? f : 0, c]; come.set(y.join(), y); } };
    (KNOWN.pokemon[id] ?? []).forEach(add);
    (old.get(id)?.[1] ?? []).forEach(add);
    for (const text of page?.pokemon ?? []) { const x = read(text); if (x) add(x); else unread.add(text); }
    if (!come.size) continue;
    const key = JSON.stringify([...come.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).map(short));
    if (!sets.has(key)) sets.set(key, sets.size);
    const special = !card || card.cardType === "SPECIAL_BACKGROUND" || !card.cardType && /^sb_/.test(card.imageUrl ?? "");
    backgrounds.push([id, KNOWN.names[id] ?? page?.name ?? old.get(id)?.[0] ?? backgroundLabel(card.proto), special ? 1 : 0, sets.get(key)]);
  }
  if (unread.size) console.warn(`::warning::Pokémon from poke-hub.fr that weren't recognised: ${[...unread].join(", ")}`);
  // backgrounds: [number, name, 1 when it isn't from a place, which of the sets]. same: numbers that are one background.
  return { species, backgrounds, sets: [...sets.keys()].map((s) => JSON.parse(s)), same: KNOWN.same };
}
