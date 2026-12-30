import test from "node:test";
import assert from "node:assert/strict";
import { pokedex } from "../scripts/pokedex.mjs";
import { KNOWN, match, readHub } from "../scripts/backgrounds.mjs";
import { releases } from "../scripts/releases.mjs";

const p = (dex, speciesId, speciesName, more = {}) => ({ dex, speciesId, speciesName, released: true, ...more });
const f = (form, name, proto, isCostume) => ({ form, name, proto, isCostume });
const source = {
  pvpoke: { pokemon: [
    p(27, "sandshrew", "Sandshrew"), p(27, "sandshrew_alolan", "Sandshrew (Alolan)", { family: { evolutions: ["sandslash_alolan"] } }), p(28, "sandslash_alolan", "Sandslash (Alolan)"), p(28, "sandslash", "Sandslash"),
    p(6, "charizard", "Charizard"), p(6, "charizard_mega_x", "Charizard (Mega X)", { tags: ["mega"] }), p(6, "charizard_shadow", "Charizard (Shadow)", { tags: ["shadow"] }),
    p(201, "unown", "Unown"), p(493, "arceus", "Arceus", { released: false }),
  ] },
  master: { costumes: { 3: { name: "Gofest 2021 Noevolve" } }, pokemon: {
    27: { name: "Sandshrew", defaultFormId: 1, forms: { 1: f(1, "Normal", "SANDSHREW_NORMAL"), 52: f(52, "Alola", "SANDSHREW_ALOLA") } }, 28: { name: "Sandslash", defaultFormId: 2, forms: { 2: f(2, "Normal", "N"), 54: f(54, "Alola", "SANDSLASH_ALOLA") } },
    6: { name: "Charizard", defaultFormId: 178, misc: { tradable: true }, forms: { 178: f(178, "Normal", "N"), 951: f(951, "Copy 2019", "CHARIZARD_COPY_2019"), 9: f(9, "Hidden", "CHARIZARD_HIDDEN") } },
    201: { name: "Unown", defaultFormId: 6, forms: { 6: f(6, "F", "UNOWN_F"), 19: f(19, "S", "UNOWN_S") } }, 493: { name: "Arceus", forms: {} },
  } },
  pictures: { pokemon: ["27.webp", "27_f52.webp", "28_f54.webp", "6.webp", "6_f951.webp", "6_e1.webp", "6_e2.webp", "6_e3.webp", "6_c3_s.webp", "201_f19.webp"] },
};
const events = (...e) => e.map(([name, start]) => ({ name, start, eventType: "max-mondays" }));
const of = (d, dex) => d.species.find((s) => s.d === dex);

test("forms, costumes and Megas that are out", () => {
  const d = pokedex({ ...source, events: [] });
  assert.deepEqual(d.species.map((s) => s.d), [6, 27, 28, 201]);
  assert.deepEqual(of(d, 6), { d: 6, n: "Charizard", c: [[3, "Ash's cap"]], e: [[951, "Clone"]], m: [2, 3], s: 1, t: 1, x: 1, g: 1 });
  assert.deepEqual(of(d, 201), { d: 201, n: "Unown", b: "F", i: 6, f: [[19, "S"]] });
});

test("backgrounds come with their Pokémon, or not at all", () => {
  const cards = [[2, "LC_2023_JEJU_AIRADVENTURES_001"], [77, "LC_2025_OSAKA_EVENT_001"], [93, "LC_2025_OSAKA_EVENT_002"], [901, "LC_2027_SPRING_GOFEST_001", "SPECIAL_BACKGROUND"], [902, "LC_2027_NOBODY_KNOWS"], [82, "LC_REGI"]];
  const hub = [{ slug: "go-fest-2027-spring", name: "GO Fest 2027: Spring", pokemon: ["Charizard", "Sandshrew Alola", "Charizard Explorer hat", "Charizard Copy 2019"] }, { slug: "go-tour-2027-x", name: "Another", pokemon: ["Unown"] }];
  const with_ = (more) => pokedex({ ...source, events: [], master: { ...source.master, locationCards: Object.fromEntries(cards.map(([id, proto, cardType]) => [id, { id, proto, cardType }])) }, pictures: { ...source.pictures, background: cards.map((c) => `${c[0]}.webp`) }, ...more });
  const shown = (d) => d.backgrounds.map(([id, name, special, set]) => [id, name, special, d.sets[set]]);
  const d = with_({ hub });
  // 93 is known to come with the Kanto starters, of which only Charizard is in this small list; 77's Pikachu isn't, so it isn't either.
  assert.deepEqual(shown(d), [[93, "Stamp Rally: EXPO 2025 Starters", 0, [6]], [901, "GO Fest 2027: Spring", 1, [6, [6, 951], [27, 52]]]]);
  // Kept when the page can't be read next time.
  assert.deepEqual(shown(with_({ before: d })), shown(d));
  assert.equal(d.same[82], 81);
});

test("a new background finds its page only when there's no doubt", () => {
  const slugs = ["go-fest-2027-spring", "go-fest-2027-tokyo", "pokemon-x", "city-safari-2027-berlin"];
  assert.equal(match({ proto: "LC_2027_TOKYO_GOFEST_001", imageUrl: "lc_GoFest2027_tokyo" }, slugs), "go-fest-2027-tokyo"); assert.equal(match({ proto: "LC_CITYSAFARI2027_BERLIN" }, slugs), "city-safari-2027-berlin");
  assert.equal(match({ proto: "LC_2027_GOFEST" }, slugs), null); assert.equal(match({ proto: "LC_X" }, slugs), null);
});

test("poke-hub.fr's page", () => {
  const html = `<select data-pokehub-bg-filter="pokemon"><option value="">Any</option><option value="7">Pikachu Brendan&#039;s hat</option><option value="9">Eevee</option></select><a href="https://poke-hub.fr/pokemon-go/backgrounds/safari_2027_x" data-search="q" data-name="City Safari 2027 : X" data-type="location" data-pokemon="9 7 5"><span>`;
  assert.deepEqual(readHub(html), [{ slug: "safari_2027_x", name: "City Safari 2027: X", pokemon: ["Eevee", "Pikachu Brendan's hat"] }]);
});

test("every known background has a name and Pokémon, each page is used once", () => {
  const ids = Object.keys(KNOWN.pokemon);
  assert.ok(ids.length >= 270); assert.ok(ids.every((id) => KNOWN.names[id] && KNOWN.pokemon[id].length)); assert.equal(new Set(Object.values(KNOWN.names)).size, ids.length);
  assert.equal(new Set(Object.values(KNOWN.hub)).size, Object.keys(KNOWN.hub).length);
});

test("what's out by date, from any source", () => {
  const row = (when, who) => `|-\n| ${when}\n| ${who}\n| note\n`;
  const wiki = {
    species: `==List of Pokémon by date==\n{|\n${row("Jul 6, 2016", "{{MSP/GO|0006|Charizard}}")}${row("Jan 19, 2027", "{{MSP/GO|0493|Arceus}}<!--{{MS|0201|Unown}}-->")}|}\n===Unreleased Pokémon===\n{{MSP/GO|0001|X}}`,
    dynamax: `{|\n${row("Sep 10, 2024", "{{MSP/GO|0006|Charizard}}")}${row("Jan 11, 2027", "{{MSP/GO|0201|Unown}}")}|}`,
    shadow: "==List of Shadow Pokémon==\n{{lop/shadow/GO|0027|Sandshrew|1|2|3|July 22, 2019|candy=X}}<!--\n-->{{lop/shadow/GO|0201|Unown|1|2|3|}}\n==Unobtainable Shadow Pokémon==",
  };
  assert.deepEqual([...releases(wiki).species.keys()], ["0006", "0493"]);
  const on = (day) => pokedex({ ...source, events: [], wiki, now: Date.parse(day) });
  assert.equal(of(on("2027-01-18"), 493), undefined); assert.ok(of(on("2027-01-19"), 493)); assert.equal(of(on("2027-01-10"), 201).x, undefined); assert.equal(of(on("2027-01-12"), 201).x, 1);
  assert.equal(of(on("2027-01-10"), 27).s, 1); assert.equal(of(on("2027-01-10"), 201).s, undefined);
  // DialgaDex knows ones that can't battle, and forms that aren't out. All "no" for one that is out only means it's behind.
  const dialga = [{ id: 493, form: "Normal", released: true }, { id: 27, form: "Normal", released: true }, { id: 27, form: "Alola", released: false }, { id: 201, form: "S", released: false }];
  const d = pokedex({ ...source, events: [], dialga });
  assert.ok(of(d, 493)); assert.equal(of(d, 27).f, undefined); assert.deepEqual(of(d, 201).f, [[19, "S"]]);
});

test("Dynamax from events once they start, with evolutions, and kept after", () => {
  const now = Date.parse("2027-01-05T00:00:00Z");
  const later = { ...source, pvpoke: { pokemon: source.pvpoke.pokemon.map((q) => ({ ...q, dex: q.dex < 100 && q.dex > 6 ? q.dex + 900 : q.dex })) }, master: { ...source.master, pokemon: { ...source.master.pokemon, 927: source.master.pokemon[27], 928: source.master.pokemon[28] } }, pictures: { pokemon: ["927_f52.webp", "928_f54.webp"] } };
  const ev = events(["Dynamax Alolan Sandshrew during Max Monday", "2027-01-04T06:00:00.000"], ["Dynamax Unown during Max Monday", "2027-01-11T06:00:00.000"]);
  assert.equal(of(pokedex({ ...later, events: ev, now: now - 2 * 86400000 }), 927).x, undefined);
  const d = pokedex({ ...later, events: ev, now });
  assert.equal(of(d, 927).x, 52); assert.equal(of(d, 928).x, 54); assert.equal(of(d, 201).x, undefined);
  const after = pokedex({ ...later, events: [], before: d, now });
  assert.equal(of(after, 927).x, 52); assert.equal(of(after, 928).x, 54);
});
