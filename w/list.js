// What's in a wishlist: the app's Wish.data and Wish.link (core/Wish.kt). Kept apart from the page so it can be tested.

/** By the app's DexKind.code: [what it says on it, its mark in c/marks]. No words where the name already says it. */
export const KINDS = [null, ["Lucky", "lucky"], ["100%"], ["XXS"], ["XXL"], ["Shadow", "shadow"], ["Purified", "purified"], null, ["Dynamax", "dynamax"], ["Gigantamax", "gigantamax"], null, null];
export const BACKGROUND = 11;
const MEGA = { 2: "Mega X", 3: "Mega Y", 4: "Primal" };

/** The part after the #: base64url, deflated JSON { t: title, i: [[kind, dex, form, costume, tempEvo, shiny, background, note], ...] }. */
export async function open(hash) {
  const bytes = Uint8Array.from(atob(hash.replace(/^#/, "").replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const text = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
  return read(JSON.parse(text));
}

/** The same from the server, or once it's out of the link. */
export function read({ t, i }) {
  if (!Array.isArray(i)) throw new Error("not a wishlist");
  const whole = (v) => (Number.isInteger(v) && v > 0 ? v : 0);
  return {
    title: String(t || "Wishlist").slice(0, 80),
    items: i.slice(0, 1000).map((x) => ({ k: whole(x[0]), d: whole(x[1]), f: whole(x[2]), c: whole(x[3]), e: whole(x[4]), s: x[5] === 1, b: whole(x[6]), note: String(x[7] || "").slice(0, 60) })),
  };
}

/** Name and what goes under it, from the Pokédex data. */
export function describe(w, dex) {
  const back = dex?.backgrounds?.find((b) => b[0] === w.b)?.[1];
  if (w.k === BACKGROUND) return [back || "Background", "Any Pokémon"];
  const s = dex?.species.find((x) => x.d === w.d);
  const named = (list, id) => list?.find((x) => x[0] === id)?.[1];
  const label = w.e ? MEGA[w.e] || "Mega" : w.c ? s?.k?.find((x) => x[0] === w.c && x[2] === w.f)?.[1] || named(s?.c, w.c) : w.f ? named(s?.f, w.f) || named(s?.e, w.f) : s?.b;
  return [s?.n || `#${w.d}`, [label, w.b ? back || "With a background" : null].filter(Boolean).join(", ")];
}
