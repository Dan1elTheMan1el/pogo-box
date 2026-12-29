import test from "node:test";
import assert from "node:assert/strict";
import { gameData, standings } from "../c/pvp.js";

// Small enough to check by hand: one Pokémon whose best IVs in a league are known from any PvP calculator.
test("Medicham's best IVs in Great League", async () => {
  const game = await (await fetch("https://raw.githubusercontent.com/Dan1elTheMan1el/pogo-scanner/data/gamemaster.json")).json();
  const [best, hundo] = standings([{ d: 308, lv: 1, iv: [5, 15, 15] }, { d: 308, lv: 1, iv: [15, 15, 15] }], 1500, false, game);
  assert.ok(best[0] < 50 && best[1] > 98, `rank ${best}`);
  assert.ok(hundo[0] > best[0]);
});
