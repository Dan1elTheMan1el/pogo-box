// What's out, by date, from Bulbapedia's lists: species, Dynamax, Gigantamax and Shadow Pokémon. They have announced
// ones too, which count from their day. PvPoke leaves out Pokémon that can't battle (Ditto, Cosmog, Shedinja).

const API = "https://bulbapedia.bulbagarden.net/w/api.php?action=parse&prop=wikitext&format=json&formatversion=2&redirects=1&page=";
export const PAGES = { species: "List of Pokémon by availability in Pokémon GO", dynamax: "Dynamax (GO)", shadow: "List of Shadow Pokémon in Pokémon GO" };
export const pageUrl = (page) => API + encodeURIComponent(page);

const DATE = /\b([A-Z][a-z]{2})[a-z]*\.? (\d{1,2}), (20\d\d)\b/;
const day = (text) => { const m = text.replace(/<!--.*?-->/gs, "").match(DATE); return m ? Date.parse(`${m[1]} ${m[2]}, ${m[3]} UTC`) : null; };

/** Rows of "| date | {{MSP/GO|0132|Ditto}}...": the first date of each number, as "0132" or "0027A". */
export function dated(wikitext) {
  const found = new Map();
  for (const row of wikitext.replace(/<!--.*?-->/gs, "").split(/^\|-.*$/m)) {
    const [, when, who] = row.split(/^\|(?!\})/m);
    const at = who && day(when);
    if (at) for (const m of who.matchAll(/\{\{MSP?(?:\/GO)?\|(\d{4}[^|}]*)\|/g)) if (!found.has(m[1])) found.set(m[1], at);
  }
  return found;
}

/** {species, dynamax, gigantamax, shadow}: each a map of number (and region letter) -> when it came out. */
export function releases({ species, dynamax, shadow }) {
  const cut = (text, from, to) => { const i = text.indexOf(from); return i < 0 ? "" : text.slice(i, to ? text.indexOf(to, i) : undefined); };
  const shadows = new Map();
  for (const m of cut(shadow ?? "", "==List of Shadow", "==Unobtainable").matchAll(/\{\{lop\/shadow\/GO\|(\d{4}[^|]*)\|(.*?)\}\}/g)) { const at = day(m[2]); if (at) shadows.set(m[1], at); }
  return { species: dated(cut(species ?? "", "==List of Pokémon by date", "===Unreleased")), dynamax: dated(dynamax ?? ""), shadow: shadows };
}
