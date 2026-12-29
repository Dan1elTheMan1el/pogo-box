// What the app's Pokédex lists: which forms, costumes, Megas, Shadows and Max Pokémon there are. Built from
//  - PvPoke: which species, Megas and Shadows are out.
//  - WatWowMap's Masterfile: every form and costume, their numbers and names, and what can be traded.
//  - WatWowMap's pictures: a form or costume counts once it has its own.
//  - ScrapedDuck's events: Dynamax and Gigantamax Pokémon as their Max Battles start, on top of the lists below.

// Out by Dec 28, 2026. A number, or [number, region] where only that form is.
const DYNAMAX = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, [27, "Alolan"], [28, "Alolan"], 58, 59, 63, 64, 65, 66, 67, 68, 92, 93, 94, 98, 99,
  106, 107, 111, 112, 113, 125, 129, 130, 131, 133, 134, 135, 136, 138, 139, 140, 141, 144, 145, 146, 163, 164, 196, 197, 213, 215, 237, 242,
  243, 244, 245, 249, 250, 280, 281, 282, 302, 320, 321, 328, 329, 330, 349, 350, 363, 364, 365, 374, 375, 376, 377, 378, 379, 380, 381, 461,
  464, 466, 470, 471, 475, 480, 481, 482, 483, 484, 519, 520, 521, 524, 525, 526, 527, 528, 529, 530, 554, 555, 568, 569, 615, 633, 634, 635,
  686, 687, 700, 761, 762, 763, 766, 780, 808, 809, 810, 811, 812, 813, 814, 815, 816, 817, 818, 819, 820, 821, 822, 823, 831, 832, 849, 850,
  851, 856, 857, 858, 870, 884, 891, 892, 895];
const GIGANTAMAX = [3, 6, 9, 12, 25, 52, 68, 94, 99, 131, 143, 569, 812, 815, 818, 849, 861];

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

const WORDS = [[/ Noevolve\b/, ""], [/\bGofest\b/, "GO Fest"], [/\bGotour\b/, "GO Tour"], [/\bWildarea\b/, "Wild Area"], [/\bTcg\b/, "TCG"], [/\bWcs\b/, "Worlds"],
  [/\bTshirt\b/, "T-shirt"], [/\bAnniv\b/, "Anniversary"], [/^Copy 2019$/, "Clone"], [/ 0(\d)$/, " $1"], [/ 1$/, ""]];
const costumeLabel = (name) => (name === "A" ? "Armored" : WORDS.reduce((s, [a, b]) => s.replace(a, b), name));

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

export function pokedex({ pvpoke, master, pictures, events, before, now = Date.now() }) {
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
    for (const s of before?.species ?? []) if (s[old]) add(s.d, s[old] === 1 ? null : s.f?.find((f) => f[0] === s[old])?.[1] ?? null);
    return found;
  };
  const dynamax = max("Dynamax", DYNAMAX, "x"), gigantamax = max("Gigantamax", GIGANTAMAX, "g");

  const species = [];
  for (const dex of [...new Set(plain.filter(out).map((p) => p.dex))].sort((a, b) => a - b)) {
    const m = master.pokemon[dex];
    if (!m) continue;
    const forms = [], costumes = [];
    for (const f of Object.values(m.forms ?? {})) {
      if (!f.form || f.form === m.defaultFormId || ["Normal", "Shadow", "Purified"].includes(f.name) || SKIP.test(f.proto) || !pics.has(`${dex}_f${f.form}`)) continue;
      const name = label(f.name, m.name);
      if (f.isCostume || EVENT.test(f.proto)) costumes.push([f.form, costumeLabel(f.name)]);
      else if (!forms.some((x) => x[1] === name)) forms.push([f.form, name]);
    }
    const worn = [...new Set([...pics].flatMap((p) => { const c = p.match(/^(\d+)_.*?c(\d+)/); return c && +c[1] === dex ? [+c[2]] : []; }))].sort((a, b) => a - b);
    const base = m.forms?.[m.defaultFormId];
    const mega = [1, 2, 3, 4].filter((e) => pics.has(`${dex}_e${e}`));
    const megas = list.some((p) => p.dex === dex && tagged(p, "mega") && out(p)) ? (mega.includes(2) ? mega.filter((e) => e !== 1) : mega) : [];
    /** 1 for the usual form, or the number of the only form it comes in. */
    const as = (r) => (r === null ? 1 : forms.find((f) => f[1] === r)?.[0] ?? 1);
    const shadows = list.filter((p) => p.dex === dex && tagged(p, "shadow") && out(p)).map(region);
    species.push({
      d: dex, n: m.name,
      // Where no form is the plain one (Unown, Vivillon), what the first one is called and its number.
      ...(forms.length && base && base.name !== "Normal" ? { b: label(base.name, m.name), i: base.form } : {}),
      ...(forms.length ? { f: forms } : {}), ...(worn.length ? { c: worn.map((c) => [c, costumeLabel(master.costumes[c]?.name ?? `Costume ${c}`)]) } : {}),
      ...(costumes.length ? { e: costumes } : {}), ...(megas.length ? { m: megas } : {}),
      ...(shadows.length ? { s: as(shadows.includes(null) ? null : shadows[0]) } : {}), ...(m.misc?.tradable ? { t: 1 } : {}),
      ...(dynamax.has(dex) ? { x: as(dynamax.get(dex)) } : {}), ...(gigantamax.has(dex) ? { g: 1 } : {}),
    });
  }
  // [number, name, 1 when it isn't from a place]
  const drawn = new Set((pictures.background ?? []).map((p) => p.replace(/\.\w+$/, "")));
  const backgrounds = Object.values(master.locationCards ?? {}).filter((c) => drawn.has(String(c.id)))
    .map((c) => [c.id, backgroundLabel(c.proto), ...(c.cardType === "SPECIAL_BACKGROUND" ? [1] : [])]);
  return { species, backgrounds };
}
