# Pogo Scanner

The public side of Pogo Scanner, an unofficial Android app that makes a Pokémon GO collection easier to search, share and battle with.

- **Website:** `index.html`, with its pictures in `img/`. GitHub Pages serves it from the `main` branch.
- **Shared collections:** `c/` shows one (`/c/?id=...`), and `hall/` lists the ones whose owners put them in the collection hall. The data comes from the app's own server. `c/search.js`, `c/pvp.js`, `c/edge.js`, `c/mapdraw.js` and `c/map.js` are ports of the app's code; `node --test test/*.mjs` checks them against the app's own results for a made-up collection.
- **Game data:** `scripts/build-data.mjs` runs every 3 hours and puts what changed on the [`data` branch](../../tree/data), where the app downloads it. Sources and credits are listed there.

Pogo Scanner isn't affiliated with, endorsed by or sponsored by Niantic, Scopely, Nintendo or The Pokémon Company. Pokémon and Pokémon GO are trademarks of their owners.
