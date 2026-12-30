import { test } from "node:test";
import assert from "node:assert/strict";
import { loadIcons, pokemonIcon } from "../c/icons.js";

test("the ball it was caught in doesn't pick the picture", async () => {
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ pokemon: ["151.webp", "151_s.webp", "151_b1_s.webp", "9.webp", "9_b2.webp"] }) });
  await loadIcons();
  const name = (p) => pokemonIcon(p).split("/").pop();
  assert.equal(name({ d: 151, s: 1, b: 1 }), "151_s.webp");
  assert.equal(name({ d: 9, b: 2, mx: 1 }), "9.webp");
  assert.equal(name({ d: 9, max: 2 }), "9_b2.webp");
});
