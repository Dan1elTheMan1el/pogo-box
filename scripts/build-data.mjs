// Builds the game data the app downloads. GitHub Actions runs it (.github/workflows/data.yml) and commits what
// changed to the "data" branch, which the app reads through raw.githubusercontent.com. Sources:
//  - PvPoke's gamemaster (MIT): base stats, types, forms, evolutions, moves.
//  - ScrapedDuck, scraped from LeekDuck.com: current raids, research and Rocket lineups.
//  - WatWowMap's Masterfile and picture index, DialgaDex's data and poke-hub.fr: what there is to collect, for the
//    Pokédex (pokedex.mjs). The last one is read once a day.
// Usage: node scripts/build-data.mjs <outDir>

import { current, schedule } from "./raid-schedule.mjs";
import { raids } from "./raids.mjs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { pokedex } from "./pokedex.mjs";
import { readHub } from "./backgrounds.mjs";

const OUT = process.argv[2] ?? "out";
const PVPOKE = "https://raw.githubusercontent.com/pvpoke/pvpoke/master/src/data/gamemaster.json";
const SCRAPED_DUCK = "https://raw.githubusercontent.com/bigfoott/ScrapedDuck/data";
const MASTERFILE = "https://raw.githubusercontent.com/WatWowMap/Masterfile-Generator/master/master-latest-everything.json";
const DIALGA = "https://raw.githubusercontent.com/mgrann03/pokemon-resources/main/pogo_pkm.min.json";
const HUB = "https://poke-hub.fr/en/pokemon-go/backgrounds";
const PICTURES = "https://raw.githubusercontent.com/WatWowMap/wwm-uicons-webp/main/index.json";

// CP multipliers by level 1..51 in 0.5 steps (the game's own values, as used by pvpoke). Fixed by the game.
const CPM = [0.0939999967813491, 0.135137430784308, 0.166397869586944, 0.192650914456886, 0.215732470154762, 0.236572655026622, 0.255720049142837, 0.273530381100769, 0.290249884128570, 0.306057381335773, 0.321087598800659, 0.335445032295077, 0.349212676286697, 0.362457748778790, 0.375235587358474, 0.387592411085168, 0.399567276239395, 0.411193549517250, 0.422500014305114, 0.432926413410414, 0.443107545375824, 0.453059953871985, 0.462798386812210, 0.472336077786704, 0.481684952974319, 0.490855810259008, 0.499858438968658, 0.508701756943992, 0.517393946647644, 0.525942508771329, 0.534354329109191, 0.542635762230353, 0.550792694091796, 0.558830599438087, 0.566754519939422, 0.574569148039264, 0.582278907299041, 0.589887911977272, 0.597400009632110, 0.604823657502073, 0.612157285213470, 0.619404110566050, 0.626567125320434, 0.633649181622743, 0.640652954578399, 0.647580963301656, 0.654435634613037, 0.661219263506722, 0.667934000492096, 0.674581899290818, 0.681164920330047, 0.687684905887771, 0.694143652915954, 0.700542893277978, 0.706884205341339, 0.713169102333341, 0.719399094581604, 0.725575616972598, 0.731700003147125, 0.734741011137376, 0.737769484519958, 0.740785574597326, 0.743789434432983, 0.746781208702482, 0.749761044979095, 0.752729105305821, 0.755685508251190, 0.758630366519684, 0.761563837528228, 0.764486065255226, 0.767397165298461, 0.770297273971590, 0.773186504840850, 0.776064945942412, 0.778932750225067, 0.781790064808426, 0.784636974334716, 0.787473583646825, 0.790300011634826, 0.792803950958807, 0.795300006866455, 0.797803921486970, 0.800300002098083, 0.802803892322847, 0.805299997329711, 0.807803863460723, 0.810299992561340, 0.812803834895026, 0.815299987792968, 0.817803806620319, 0.820299983024597, 0.822803778631297, 0.825299978256225, 0.827803750922782, 0.830299973487854, 0.832803753381377, 0.835300028324127, 0.837803755931569, 0.840300023555755, 0.842803729034748, 0.845300018787384];

async function get(url, as = "json") {
  const res = await fetch(url, { headers: { "User-Agent": "pogo-box-data (https://github.com/Dan1elTheMan1el/pogo-box)" }, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res[as]();
}
/** Adds to what's known already, so the rest goes ahead without it. */
const extra = (what, promise) => promise.catch((e) => { console.warn(`::warning::${what} couldn't be read: ${e.message}`); return undefined; });

/** "ninetales_alolan" -> { base: "ninetales", form: "alolan" } using the species name's parentheses. */
function formOf(p) {
  const m = p.speciesName.match(/\(([^)]+)\)$/);
  return m ? m[1] : "Normal";
}

/** What the Rocket battle simulator needs, in pvpoke's own shape so the app can read either copy. */
function battle(gm) {
  const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
  return {
    source: "pvpoke",
    timestamp: gm.timestamp,
    moves: gm.moves.map((m) => pick(m, ["moveId", "name", "type", "power", "energy", "energyGain", "turns", "cooldown",
      "buffs", "buffsSelf", "buffsOpponent", "buffTarget", "buffApplyChance", "isMegaMove", "unlisted"])),
    pokemon: gm.pokemon.map((p) => ({
      ...pick(p, ["dex", "speciesName", "speciesId", "baseStats", "types", "fastMoves", "chargedMoves", "eliteMoves",
        "legacyMoves", "released"]),
      tags: (p.tags ?? []).filter((t) => ["legendary", "mythical", "ultrabeast", "mega", "duplicate"].includes(t)),
      ...(p.formChange ? { formChange: true } : {}),
      // The attack a Mega that can reach Super Max Level always has.
      ...(p.tags?.includes("mega") && p.extraChargedMoves ? { extraChargedMoves: p.extraChargedMoves } : {}),
    })),
  };
}

function gamemaster(gm) {
  const species = gm.pokemon
    // Shadow and Mega entries share or override base stats in ways the scanner doesn't need yet.
    .filter((p) => !p.tags?.includes("shadow") && !p.tags?.includes("mega") && !p.speciesId.includes("_mega"))
    .map((p) => ({
      id: p.speciesId,
      dex: p.dex,
      name: p.speciesName.replace(/\s*\([^)]*\)$/, ""),
      form: formOf(p),
      stats: [p.baseStats.atk, p.baseStats.def, p.baseStats.hp],
      types: p.types.filter((t) => t !== "none"),
      family: p.family?.id ?? null,
      parent: p.family?.parent ?? null,
      evolutions: p.family?.evolutions ?? [],
      tags: (p.tags ?? []).filter((t) => ["legendary", "mythical", "ultrabeast", "shadoweligible", "regional"].includes(t)),
      released: p.released !== false,
    }));
  return { source: "pvpoke", sourceTimestamp: gm.timestamp, cpm: CPM, species };
}

function names(master) {
  const table = (list, id) => Object.fromEntries(list.filter((x) => x[id] && x.proto).map((x) => [x[id], /^VM?N?_/.test(x.proto) ? x.name.toUpperCase().replace(/ /g, "_") : x.proto]));
  return {
    HoloPokemonMove: table(Object.values(master.moves), "id"), Form: table(Object.values(master.pokemon).flatMap((p) => Object.values(p.forms ?? {})), "form"),
    Costume: table(Object.values(master.costumes), "id"), Item: table(Object.values(master.items), "id"),
  };
}

/** Each file, how to make it, and what it must contain. A bad or missing source keeps the copy published before. */
const pvpoke = get(PVPOKE), masterfile = get(MASTERFILE);
pvpoke.catch(() => {}); masterfile.catch(() => {});
const lineups = readFile(`${OUT}/raids-schedule.json`, "utf8").then(JSON.parse).catch(() => null)
  .then((before) => schedule({ get, before, warn: (w) => console.warn(`::warning::${w}`) }));
lineups.catch(() => {});
const FILES = {
  "gamemaster.json": [async () => gamemaster(await pvpoke), (d) => d.species.length > 900],
  "battle.json": [async () => battle(await pvpoke), (d) => d.pokemon.length > 900 && d.moves.length > 250],
  "rocket.json": [() => get(`${SCRAPED_DUCK}/rocketLineups.min.json`), (d) => Array.isArray(d) && d.length > 0],
  // Every lineup LeekDuck has announced, for the app to switch and look ahead by its own clock.
  "raids-schedule.json": [() => lineups, (d) => d.lineups.some((l) => !l.shadow)],
  // Today's bosses. ScrapedDuck's copy and the event calendar are for when the schedule can't be read.
  "raids.json": [async () => {
    const list = await lineups.then((d) => current(d.lineups), () => []);
    if (list.length) return list;
    const [page, events] = await Promise.all([get(`${SCRAPED_DUCK}/raids.min.json`), extra("The event calendar", get(`${SCRAPED_DUCK}/events.min.json`))]);
    const gm = events && await extra("Stats for new raid bosses", pvpoke);
    return gm ? raids({ page, events, species: gm.pokemon, cpm: CPM, warn: (w) => console.warn(`::warning::${w}`) }) : page;
  }, (d) => Array.isArray(d) && d.length > 0],
  "research.json": [() => get(`${SCRAPED_DUCK}/research.min.json`), (d) => Array.isArray(d) && d.length > 0],
  // The game's own names by number, in the shape of the app's bundled pogo_enums.json, for what's newer than the app.
  "names.json": [async () => names(await masterfile), (d) => Object.keys(d.HoloPokemonMove).length > 400 && Object.keys(d.Form).length > 1400],
  "pokedex.json": [async () => {
    const [master, pictures, events] = await Promise.all([masterfile, get(PICTURES), get(`${SCRAPED_DUCK}/events.min.json`)]);
    // The copy published before keeps Max Pokémon whose event is over.
    const before = await readFile(`${OUT}/pokedex.json`, "utf8").then(JSON.parse).catch(() => null);
    const today = new Date().toISOString().slice(0, 10), daily = before?.read !== today;
    const hub = daily ? await extra("poke-hub.fr", get(HUB, "text").then(readHub)) : null;
    const dialga = await extra("DialgaDex", get(DIALGA));
    return { ...pokedex({ pvpoke: await pvpoke, master, pictures, events, before, dialga, hub }), read: hub ? today : before?.read };
  }, (d) => d.species.length > 900 && d.species.filter((s) => s.f).length > 80 && d.species.filter((s) => s.c).length > 50 && d.backgrounds.length > 250 && d.sets.length > 60],
};

await mkdir(OUT, { recursive: true });
for (const [name, [make, valid]] of Object.entries(FILES)) {
  try {
    const data = await make();
    if (!valid(data)) throw new Error("looks empty or incomplete");
    const text = JSON.stringify(data);
    await writeFile(`${OUT}/${name}`, text);
    console.log(`${name}: ${text.length} bytes`);
  } catch (e) {
    console.error(`::error::${name} was not updated: ${e.message}`);
    process.exitCode = 1;
  }
}
