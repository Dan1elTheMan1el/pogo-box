import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { raids } from "../scripts/raids.mjs";

const { page, events, species } = JSON.parse(await readFile(new URL("fixtures/raids-2026-12-30.json", import.meta.url)));
// Read out of the script, as importing it would start a build.
const cpm = JSON.parse((await readFile(new URL("../scripts/build-data.mjs", import.meta.url), "utf8")).match(/const CPM = (\[[^\]]+\])/)[1]);
const at = (now, p = page) => raids({ page: p, events, species, cpm, now: Date.parse(now) });
const names = (list, tier, shadow = false) => list.filter((b) => b.tier === tier && b.name.startsWith("Shadow ") === shadow).map((b) => b.name);

test("a page left behind is corrected from the calendar", () => {
  const list = at("2026-12-31T02:00:00Z");
  assert.deepEqual(names(list, "5-Star Raids"), ["Tornadus (Therian)", "Thundurus (Therian)", "Landorus (Therian)"]);
  assert.deepEqual(names(list, "Mega Raids"), ["Mega Falinks"]);
  assert.deepEqual(names(list, "5-Star Raids", true), ["Shadow Dialga"]);
  assert.equal(names(list, "1-Star Raids").length, 3); assert.equal(names(list, "3-Star Raids").length, 3); assert.equal(names(list, "3-Star Raids", true).length, 3);
  const [tornadus, thundurus] = list.filter((b) => b.name.includes("Therian")), falinks = list.find((b) => b.name === "Mega Falinks");
  // As published by Dexerto and Pokémon GO Hub.
  assert.deepEqual(tornadus.combatPower, { normal: { min: 1756, max: 1837 }, boosted: { min: 2196, max: 2296 } });
  assert.deepEqual(thundurus.combatPower, { normal: { min: 2002, max: 2091 }, boosted: { min: 2503, max: 2614 } });
  assert.deepEqual([falinks.combatPower.normal.max, falinks.combatPower.boosted.max], [1347, 1683]);
  assert.match(tornadus.image, /pm641\.fTHERIAN\.icon\.png$/); assert.match(falinks.image, /pm870\.fMEGA\.icon\.png$/);
  assert.ok(tornadus.canBeShiny); assert.deepEqual(thundurus.boostedWeather.map((w) => w.name), ["rainy", "windy"]);
});

test("made entries match the page's own", () => {
  const list = at("2026-12-28T12:00:00Z", page.filter((b) => !["Lugia", "Mega Glalie", "Shadow Dialga"].includes(b.name)));
  for (const name of ["Lugia", "Mega Glalie", "Shadow Dialga"]) assert.deepEqual(list.find((b) => b.name === name), page.find((b) => b.name === name));
});

test("a page that's up to date stays as it is", () => {
  assert.deepEqual(at("2026-12-28T12:00:00Z"), page);
  const extra = { ...page.find((b) => b.name === "Lugia"), name: "Armored Mewtwo", image: "https://x/pm150.fA.icon.png" };
  assert.ok(at("2026-12-28T12:00:00Z", [...page, extra]).some((b) => b.name === "Armored Mewtwo"));
});

test("old bosses stay until new ones start, and the next Shadow boss takes over", () => {
  assert.deepEqual(names(at("2026-12-30T05:00:00Z"), "5-Star Raids"), ["Lugia"]);
  assert.deepEqual(names(at("2027-01-06T07:00:00Z"), "5-Star Raids", true), ["Shadow Palkia"]);
  assert.deepEqual(names(at("2027-01-06T07:00:00Z"), "Mega Raids"), ["Mega Latios"]);
});

test("without stats the page is kept", () => {
  assert.deepEqual(names(raids({ page, events, species: [], cpm, now: Date.parse("2026-12-31T02:00:00Z") }), "5-Star Raids"), ["Lugia"]);
});
