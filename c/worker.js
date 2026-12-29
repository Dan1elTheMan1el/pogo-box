// Work that would make scrolling stutter: drawing map tiles, and building searches for picked Pokémon.
import { drawTile } from "./mapdraw.js";
import { searchContext } from "./search.js";
import { selectionSearch } from "./selection.js";

let ctx = null;
onmessage = async ({ data: m }) => {
  if (m.collection) ctx = searchContext(m.collection);
  else if (m.picks) { const all = ctx.data.p; postMessage({ id: m.id, result: selectionSearch(m.picks.map((i) => all[i]), ctx) }); }
  else if (m.tile) {
    try {
      const t = await drawTile(m.tile, m.pixels);
      postMessage({ id: m.id, result: t }, [t.image]);
    } catch (e) { postMessage({ id: m.id, error: String(e) }); }
  }
};
