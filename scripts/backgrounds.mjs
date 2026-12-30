// Which Pokémon come with which background. backgrounds.json has every one known by Dec 29, 2026, checked by hand
// against poke-hub.fr and Bulbapedia; poke-hub.fr's list is read again for what's new since.

import { readFileSync } from "node:fs";

/** hub: our number -> their address; same: numbers that are one background to a player; names; pokemon: number -> [[species, form, costume]]. */
export const KNOWN = JSON.parse(readFileSync(new URL("./backgrounds.json", import.meta.url)));

const flat = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const unescape = (s) => s.replace(/&#0?39;|&rsquo;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
/** What they call costumes -> the game's costume numbers. */
const WORN = { explorerhat: [68], partyhat: [11, 78], redpartyhat: [11], summerhat: [5], springhat: [12], safarihat: [13], beanie: [8], mayisbow: [61], maysbow: [61], brendanshat: [62], blanche: [64], candela: [65], spark: [66], cempasuchil: [70, 58], costume2020: [] };
const FORM_WORDS = { alola: "alola", alolan: "alola", hisuian: "hisuian", galarian: "galarian", paldeaaqua: "paldeaaqua", wearingamodernjacket: "wildarea202601", coina1: "coina1" };

/** Their page -> [{slug, name, pokemon: ["Eevee Explorer hat", ...]}] */
export function readHub(html) {
  const list = html.match(/data-pokehub-bg-filter="pokemon">(.*?)<\/select>/s)?.[1] ?? "";
  const names = new Map([...list.matchAll(/<option value="(\d+)">(.*?)<\/option>/g)].map((m) => [m[1], unescape(m[2])]));
  return [...html.matchAll(/href="https:\/\/poke-hub\.fr\/pokemon-go\/backgrounds\/([^"]+)"[^>]*?data-name="([^"]*)"[^>]*?data-pokemon="([^"]*)"/g)]
    .map((m) => ({ slug: m[1], name: unescape(m[2]).replace(/ : /g, ": "), pokemon: m[3].split(" ").map((id) => names.get(id)).filter(Boolean) }));
}

/** "Eevee Explorer hat" -> [133, 0, 68]; null when it can't be told. [species]: the masterfile's; [worn]: costume numbers a species has. */
export function resolver(species, worn) {
  const byName = new Map(Object.entries(species).map(([dex, p]) => [flat(p.name), { ...p, dex: +dex }]));
  return (text) => {
    const words = text.split(" ");
    for (let n = words.length; n > 0; n--) {
      const p = byName.get(flat(words.slice(0, n).join("")));
      if (!p) continue;
      const rest = flat(words.slice(n).join("")), dex = p.dex;
      if (!rest) return [dex, 0, 0];
      const code = (f) => flat(f.proto.replace(/_/g, " ")).replace(flat(p.name), "");
      const forms = Object.values(p.forms).filter((f) => f.form), want = FORM_WORDS[rest] ?? rest;
      const f = forms.find((x) => code(x) === want || flat(x.name) === want) ?? forms.find((x) => code(x).replace(/0?1$/, "") === want);
      if (f) return [dex, f.form === p.defaultFormId ? 0 : f.form, 0];
      const c = (WORN[rest] ?? []).find((x) => worn(dex).has(x));
      return c ? [dex, 0, c] : null;
    }
    return null;
  };
}

const NUMBERS = /^(0+|001|lc|sb|specialbackground|special|background|global)$/;
const parts = (s) => s.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase().replace(/gofest/g, "go_fest").replace(/gotour/g, "go_tour").replace(/gowa/g, "go_wild_area").replace(/citysafari/g, "city_safari")
  .split(/[^a-z0-9]+/).filter((w) => w && !NUMBERS.test(w));
/** The game's code for a new background -> their address, when exactly one has all its words in it. */
export function match(card, slugs) {
  const have = new Set(parts(`${card.proto} ${card.imageUrl ?? ""}`).flatMap((w) => [w, ...(w.match(/^([a-z]+)(20\d\d)$/)?.slice(1) ?? [])]));
  const hits = slugs.filter((s) => { const w = parts(s); return w.length > 1 && w.every((x) => have.has(x)); });
  return hits.length === 1 ? hits[0] : null;
}
