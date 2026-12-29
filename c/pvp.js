// PvP IV ranks, worked out here from what was shared: the app's PvpField and PvpStandings (core/Pvp.kt) and its choice
// of forms (GameDataRepository.pvpTargets). Rank 1 to 4,096 by stat product at the highest level that fits the cap.

const GAME_DATA = "https://raw.githubusercontent.com/Dan1elTheMan1el/pogo-scanner/data/gamemaster.json";
const MAX_LEVEL = 50;
const REGIONAL = new Set(["Alolan", "Galarian", "Hisuian", "Paldean"]);

export async function gameData() {
  const r = await fetch(GAME_DATA);
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

/** Every IV set of one species in a league: its stat product, CP and level. [cap] null: no limit. */
export function field([atk, def, sta], cap, cpm) {
  const product = new Float64Array(4096).fill(-1), cp = new Int32Array(4096), level = new Float64Array(4096);
  const top = Math.min(cpm.length - 1, (MAX_LEVEL - 1) * 2);
  let most = -1;
  for (let i = 0; i < 4096; i++) {
    const a = atk + (i >> 8), d = def + ((i >> 4) & 15), s = sta + (i & 15), base = a * Math.sqrt(d) * Math.sqrt(s);
    const cpAt = (n) => Math.max(10, Math.floor((base * cpm[n] * cpm[n]) / 10));
    let lo = cap === null ? top : 0;
    if (cap !== null) {
      if (cpAt(0) > cap) continue;
      for (let hi = top; lo < hi;) { const mid = (lo + hi + 1) >> 1; if (cpAt(mid) <= cap) lo = mid; else hi = mid - 1; }
    }
    const m = cpm[lo];
    product[i] = a * m * d * m * Math.max(10, Math.floor(s * m));
    cp[i] = cpAt(lo);
    level[i] = 1 + lo / 2;
    if (product[i] > most) most = product[i];
  }
  return { product, cp, level, most };
}

/** [rank, percent of rank 1's stat product], or null when it can't take part: over the cap, or past the level it needs. */
export function standing(f, iv, lv) {
  const i = iv[0] * 256 + iv[1] * 16 + iv[2], { product, cp } = f, mine = product[i];
  // A Best Buddy boost goes past level 50, the most that's counted here.
  if (mine < 0 || f.level[i] < Math.min(lv, MAX_LEVEL)) return null;
  let better = 0;
  for (let o = 0; o < 4096; o++) {
    if (product[o] > mine || (product[o] === mine && o !== i && (cp[o] > cp[i] || (cp[o] === cp[i] && (o >> 8 > i >> 8 || (o >> 8 === i >> 8 && o < i)))))) better++;
  }
  return [better + 1, (mine / f.most) * 100];
}

/** What a species in a form can fight as: itself, then everything it can still evolve into. */
export function targets(game) {
  const byDex = new Map(), byId = new Map();
  for (const s of game.species) {
    byId.set(s.id, s);
    if (!byDex.has(s.dex)) byDex.set(s.dex, []);
    const forms = byDex.get(s.dex);
    if (!forms.some((f) => f.form === s.form)) forms.push(s);
  }
  const label = (s) => (s.form === "Normal" ? s.name : REGIONAL.has(s.form) ? `${s.form} ${s.name}` : `${s.name} (${s.form})`);
  return (dex, form) => {
    const forms = byDex.get(dex);
    if (!forms) return [];
    // Forms that differ only in looks count as one, named after the normal one where that's among them.
    const kinds = new Map();
    for (const f of forms) { const k = `${f.stats}|${f.types}`; if (!kinds.has(k)) kinds.set(k, []); kinds.get(k).push(f); }
    const groups = [...kinds.values()].map((g) => [g.find((f) => f.form === "Normal") || g[0], g]).sort((a, b) => (b[0].form === "Normal") - (a[0].form === "Normal"));
    const wanted = (form || "Normal").toLowerCase();
    const start = (groups.find(([, g]) => g.some((f) => f.form.toLowerCase() === wanted)) || groups[0])[0];
    const seen = new Set(), queue = [start.id], out = [];
    while (queue.length) {
      const id = queue.shift(), s = byId.get(id);
      if (seen.has(id)) continue;
      seen.add(id);
      if (!s) continue;
      queue.push(...(s.evolutions || []));
      if (!out.some((t) => t.name === label(s) && String(t.stats) === String(s.stats))) out.push({ name: label(s), stats: s.stats });
    }
    return out;
  };
}

/**
 * The best standing of each of [mons] ({ d, fl, lv, iv }), as itself or, with [evolutions], anything it can still become:
 * [rank, percent, what it evolved into or null], or null when it can't take part.
 */
export function standings(mons, cap, evolutions, game) {
  const find = targets(game), kinds = new Map(), fighters = new Map(), best = new Array(mons.length).fill(null);
  mons.forEach((p, i) => { const k = `${p.d}|${p.fl || ""}`; if (!kinds.has(k)) kinds.set(k, []); kinds.get(k).push(i); });
  for (const members of kinds.values()) {
    const p = mons[members[0]];
    find(p.d, p.fl).slice(0, evolutions ? undefined : 1).forEach((t, n) => {
      const k = `${t.name}|${t.stats}`;
      if (!fighters.has(k)) fighters.set(k, { t, members: [] });
      for (const i of members) fighters.get(k).members.push([i, n > 0]);
    });
  }
  for (const { t, members } of fighters.values()) {
    const f = field(t.stats, cap, game.cpm);
    for (const [i, evolved] of members) {
      const s = standing(f, mons[i].iv, mons[i].lv);
      if (s && (!best[i] || s[0] < best[i][0])) best[i] = [...s, evolved ? t.name : null];
    }
  }
  return best;
}
