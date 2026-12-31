// LeekDuck's raid schedule: every lineup, now and announced, with its times and bosses. Its raid page picks from the same
// list in the browser, so this is right on days when the page's own HTML (which ScrapedDuck reads) still has the last bosses.

export const LEEK_DUCK = "https://leekduck.com";
const HOUR = 3600_000;
const ENTITIES = { "&#39;": "'", "&#x27;": "'", "&rsquo;": "’", "&quot;": '"', "&amp;": "&", "&nbsp;": " ", "&eacute;": "é" };
const text = (s) => s.replace(/<[^>]*>/g, "").replace(/&[#\w]+;/g, (e) => ENTITIES[e] ?? e).replace(/\s+/g, " ").trim();
const full = (src) => (src.startsWith("/") ? LEEK_DUCK + src : src);

/** A lineup page's bosses, in the shape of ScrapedDuck's raids.json. */
export function bossesOf(html) {
  return html.split(/<div class="tier"/).slice(1).flatMap((tier) => {
    const label = text(tier.match(/class="tier-label"[^>]*>([\s\S]*?)<\/span>/)?.[1] ?? "");
    return tier.split(/<div class="card[ "]/).slice(1).map((card) => {
      const cp = (part) => {
        const m = card.match(new RegExp(`${part}[\\s\\S]*?cp_prefix">[^<]*</span>\\s*([\\d,]+)(?:\\s*[-–]\\s*([\\d,]+))?`));
        const n = (s) => Number(s.replace(/,/g, ""));
        return m ? { min: n(m[1]), max: n(m[2] ?? m[1]) } : { min: 0, max: 0 };
      };
      return {
        name: text(card.match(/<p class="name[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? ""), tier: label, canBeShiny: card.includes('class="shiny-icon"'),
        types: [...card.matchAll(/<img class="type\d"\s+title="([^"]+)"\s+src="([^"]+)"/g)].map((m) => ({ name: m[1].toLowerCase(), image: full(m[2]) })),
        combatPower: { normal: cp('class="cp-range"'), boosted: cp('class="boosted-cp"') },
        boostedWeather: [...card.matchAll(/<img class="weather\d"\s+alt="([^"]+)"\s+src="([^"]+)"/g)].map((m) => ({ name: m[1].toLowerCase(), image: full(m[2]) })),
        image: full(card.match(/<img[^>]*src="([^"]*pokemon_icons[^"]*)"/)?.[1] ?? ""),
      };
    }).filter((b) => b.name && b.tier && b.image);
  });
}

/** "2026-12-30 06:00:00 -0800" -> "2026-12-30T06:00" where it's everyone's own time, else with its offset. */
const time = (s, local) => { const m = s.match(/^(\S+) (\d\d:\d\d):\d\d ([+-]\d\d)(\d\d)$/); return m ? `${m[1]}T${m[2]}${local ? "" : `:00${m[3]}:${m[4]}`}` : null; };
/** Local times read as UTC; see raids.mjs. */
const at = (s) => Date.parse(s.length === 16 ? `${s}:00Z` : s);

/** [before]: what was published last. Pages are only read again when the list changed or on a new day. */
export async function schedule({ get, before, now = Date.now(), warn = () => {} }) {
  const list = await get(`${LEEK_DUCK}/raids/manifest.json`), read = new Date(now).toISOString().slice(0, 10);
  const known = new Map((before?.lineups ?? []).map((l) => [l.id, l]));
  const same = before?.generated === list.generated_at && before?.read === read;
  const lineups = [];
  for (const [entries, shadow] of [[list.regular_raids, false], [list.shadow_raids, true]]) for (const r of entries ?? []) {
    const start = time(r.start_date, r.local_time), end = time(r.end_date, r.local_time);
    if (!start || !end || !/^[\w-]+$/.test(r.slug)) { warn(`Raid lineup skipped: ${r.slug}`); continue; }
    if (at(end) + 24 * HOUR < now) continue;
    let bosses = same ? known.get(r.slug)?.bosses : null;
    if (!bosses) {
      try { bosses = bossesOf(await get(`${LEEK_DUCK}/raids/${r.slug}`, "text")); } catch (e) { warn(`Raid lineup ${r.slug}: ${e.message}`); }
      if (!bosses?.length) bosses = known.get(r.slug)?.bosses;
    }
    if (!bosses?.length) { warn(`No bosses for the raid lineup ${r.slug}`); continue; }
    lineups.push({ id: r.slug, title: r.title, start, end, shadow, tags: r.tags ?? [], bosses });
  }
  return { source: "leekduck.com", generated: list.generated_at, read, lineups };
}

/**
 * Who's in raids now. When lineups overlap, each tier goes by the one that ends first: an event over the usual weeks.
 * Between lineups the last one stays, for up to 8 hours.
 */
export function current(lineups, now = Date.now()) {
  const tiers = new Map();
  const rank = (l) => (at(l.end) > now ? at(l.end) : Number.MAX_SAFE_INTEGER - at(l.end));
  for (const l of lineups.filter((l) => at(l.start) <= now && now < at(l.end) + 8 * HOUR).sort((a, b) => rank(a) - rank(b)))
    for (const tier of new Set(l.bosses.map((b) => b.tier))) {
      const key = `${l.shadow} ${tier}`;
      if (!tiers.has(key)) tiers.set(key, { shadow: l.shadow, bosses: l.bosses.filter((b) => b.tier === tier) });
    }
  return [...tiers.values()].sort((a, b) => a.shadow - b.shadow).flatMap((t) => t.bosses);
}
