// Current raid bosses: LeekDuck's raid page, corrected with its event calendar for the days the page is behind.

const WEATHER = { grass: "sunny", ground: "sunny", fire: "sunny", water: "rainy", electric: "rainy", bug: "rainy", normal: "partly cloudy", rock: "partly cloudy",
  fairy: "cloudy", fighting: "cloudy", poison: "cloudy", flying: "windy", dragon: "windy", psychic: "windy", ice: "snow", steel: "snow", dark: "fog", ghost: "fog" };
const HOUR = 3600_000;
const ORDER = ["1-star", "2-star", "3-star", "4-star", "5-star", "6-star", "mega"];

/** "5-star", "mega", "shadow 5-star": bosses that take turns. */
const pageGroup = (b) => (b.name.startsWith("Shadow ") ? "shadow " : "") + (/^mega raids$/i.test(b.tier) ? "mega" : b.tier.toLowerCase().replace(/ raids$/, ""));
function eventGroup(name) {
  if (/ in shadow raids$/i.test(name)) return "shadow 5-star";
  if (/ in mega raids$/i.test(name)) return "mega";
  const star = name.match(/ in (\d)-star raid battles$/i);
  return star ? `${star[1]}-star` : null;
}
const dexOf = (image) => Number(image?.match(/(?:pm|pokemon_icon_)0*(\d+)/)?.[1]) || null;
/** The same Pokémon under either spelling of its name; Mega X and Y are told apart. */
const key = (b) => `${dexOf(b.image)}${b.name.match(/^Mega .* ([XYZ])$/)?.[1] ?? ""}`;

function find(species, name, dex) {
  const mega = name.match(/^(Mega|Primal) (.+?)(?: ([XYZ]))?$/), form = name.match(/^(.+?) \((.+?)(?: Forme?)?\)$/);
  const own = species.filter((p) => p.dex === dex && !p.speciesName.includes("(Shadow)"));
  if (mega) return own.find((p) => p.speciesName === `${mega[2]} (${mega[1]}${mega[3] ? " " + mega[3] : ""})`);
  if (form) return own.find((p) => p.speciesName === `${form[1]} (${form[2]})`);
  return own.find((p) => p.speciesName === name) ?? own.find((p) => p.speciesName.startsWith(`${name} (`) && !/\((Mega|Primal)/.test(p.speciesName));
}

/** A boss in the page's own shape. Null when its stats aren't known. */
function boss(e, group, species, cpm) {
  const dex = dexOf(e.image), p = find(species, e.name, dex);
  if (!p) return null;
  const shadow = group.startsWith("shadow "), mega = /^(Mega|Primal) /.test(e.name);
  // You catch the usual one, not the Mega.
  const s = (mega ? find(species, e.name.replace(/^(Mega|Primal) /, "").replace(/ [XYZ]$/, ""), dex) : p)?.baseStats;
  if (!s) return null;
  const cp = (level, iv) => Math.max(10, Math.floor((s.atk + iv) * Math.sqrt((s.def + iv) * (s.hp + iv)) * cpm[(level - 1) * 2] ** 2 / 10));
  const range = (level) => ({ min: cp(level, shadow ? 6 : 10), max: cp(level, 15) });
  const types = p.types.filter((t) => t !== "none");
  const form = mega || e.name.includes("(") ? p.speciesName.match(/\(([^)]+)\)/)?.[1].toUpperCase().replace(/[^A-Z0-9]+/g, "_") : null;
  return {
    name: (shadow ? "Shadow " : "") + e.name, tier: group === "mega" ? "Mega Raids" : `${group.replace("shadow ", "").replace("star", "Star")} Raids`, canBeShiny: e.canBeShiny,
    types: types.map((name) => ({ name, image: `https://leekduck.com/assets/img/types/${name}.png` })),
    combatPower: { normal: range(20), boosted: range(25) },
    boostedWeather: [...new Set(types.map((t) => WEATHER[t]))].map((name) => ({ name, image: `https://leekduck.com/assets/img/weather/${name === "snow" ? "snowy" : name.replace(" ", "")}.png` })),
    image: `https://cdn.leekduck.com/assets/img/pokemon_icons/pm${dex}${form ? `.f${form}` : ""}.icon.png`,
  };
}

/** Who an event brings. When several share it, only the "shinies" list names them. */
function bosses(event, group) {
  const { bosses = [], shinies = [] } = event.extraData?.raidbattles ?? {};
  const shiny = (b) => b.canBeShiny || shinies.some((s) => s.name === b.name);
  if (bosses.length) return bosses.map((b) => ({ ...b, canBeShiny: shiny(b) }));
  return shinies.filter((s) => group !== "mega" || /^(Mega|Primal) /.test(s.name)).map((s) => ({ ...s, canBeShiny: true }));
}

/**
 * [events] have local times without a zone. They're read as UTC: bosses change at 6 am after a gap from 10 pm,
 * so new ones show up by the morning in Europe and the Americas, and about when the old ones leave on the west coast.
 */
export function raids({ page, events, species, cpm, now = Date.now(), warn = () => {} }) {
  const at = (s) => Date.parse(/Z$|[+-]\d\d:\d\d$/.test(s) ? s : `${s}Z`);
  const calendar = events.filter((e) => e.eventType === "raid-battles").map((e) => ({ e, group: eventGroup(e.name) })).filter((x) => x.group);
  let list = [...page];
  for (const group of new Set(calendar.map((x) => x.group))) {
    const on = calendar.filter((x) => x.group === group && at(x.e.start) <= now && now < at(x.e.end));
    if (!on.length) continue;
    const wanted = on.flatMap((x) => bosses(x.e, group));
    const made = wanted.map((b) => ({ b, made: boss(b, group, species, cpm) }));
    made.filter((x) => !x.made).forEach((x) => warn(`No stats for the raid boss ${x.b.name}`));
    const current = new Set(wanted.map(key)), listed = list.filter((b) => pageGroup(b) === group);
    const fresh = listed.some((b) => current.has(key(b)));
    // Nothing usable in the calendar: the page is all there is.
    if (!fresh && !made.some((x) => x.made)) continue;
    const over = new Set(calendar.filter((x) => x.group === group && at(x.e.end) + 8 * HOUR <= now).flatMap((x) => bosses(x.e, group).map(key)));
    const keep = fresh ? listed.filter((b) => current.has(key(b)) || !over.has(key(b))) : [];
    const have = new Set(keep.map(key));
    list = list.filter((b) => pageGroup(b) !== group).concat(keep, made.filter((x) => x.made && !have.has(key(x.b))).map((x) => x.made));
  }
  const rank = (b) => { const g = pageGroup(b), i = ORDER.indexOf(g.replace("shadow ", "")); return (g.startsWith("shadow ") ? 100 : 0) + (i < 0 ? 50 : i); };
  return list.map((b, i) => [b, i]).sort((x, y) => rank(x[0]) - rank(y[0]) || x[1] - y[1]).map((x) => x[0]);
}
