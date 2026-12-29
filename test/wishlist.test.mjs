import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { KINDS, describe, open } from "../w/list.js";

// Made by the app (its WishTest): a shiny Alolan Vulpix from 2019, an XXL Vulpix and a background.
const link = readFileSync(new URL("./fixtures/wishlist.txt", import.meta.url), "utf8").trim();
const dex = { species: [{ d: 37, n: "Vulpix", f: [[56, "Alolan"]], c: [[57, "Fall 2022"]], e: [[900, "Clone"]] }, { d: 6, n: "Charizard", m: [2, 3] }, { d: 201, n: "Unown", b: "F", f: [[19, "S"]] }], backgrounds: [[12, "Taipei 2025"]] };

test("opens a link the app made", async () => {
  const list = await open("#" + link);
  assert.equal(list.title, "Dan's wishlist");
  assert.deepEqual(list.items.map((w) => describe(w, dex)), [["Vulpix", "Alolan"], ["Vulpix", ""], ["Taipei 2025", "Any Pokémon"]]);
  assert.deepEqual(list.items.map((w) => [w.s, w.note, KINDS[w.k]?.[0]]), [[true, "2019 é", undefined], [false, "", "XXL"], [false, "", undefined]]);
  await assert.rejects(open("#" + link.slice(0, 30)));
  await assert.rejects(open("#nonsense"));
});

test("names", () => {
  const w = { k: 0, d: 6, f: 0, c: 0, e: 0, s: false, b: 0, note: "" };
  assert.deepEqual([{ ...w, k: 7, e: 2 }, { ...w, d: 37, c: 57, b: 12 }, { ...w, d: 37, f: 900 }, { ...w, d: 201 }, { ...w, d: 999 }].map((x) => describe(x, dex)),
    [["Charizard", "Mega X"], ["Vulpix", "Fall 2022, Taipei 2025"], ["Vulpix", "Clone"], ["Unown", "F"], ["#999", ""]]);
  assert.deepEqual(describe(w, null), ["#6", ""]);
});
