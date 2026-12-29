// Work that would make scrolling stutter: drawing map tiles and PvP ranks.
import { drawTile } from "./mapdraw.js";
import { gameData, standings } from "./pvp.js";

let game = null;
onmessage = async ({ data: m }) => {
  if (m.pvp || m.leagues) {
    try {
      game ??= gameData();
      const stats = await game;
      postMessage({ id: m.id, result: m.pvp ? standings(m.pvp.mons, m.pvp.cap, m.pvp.evolutions, stats) : m.leagues.caps.map((cap) => standings([m.leagues.mon], cap, true, stats)[0]) });
    } catch (e) { game = null; postMessage({ id: m.id, error: String(e) }); }
  } else if (m.tile) {
    try {
      const t = await drawTile(m.tile, m.pixels);
      postMessage({ id: m.id, result: t }, [t.image]);
    } catch (e) { postMessage({ id: m.id, error: String(e) }); }
  }
};
