import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { current, schedule } from "../scripts/raid-schedule.mjs";

const { manifest, pages } = JSON.parse(await readFile(new URL("fixtures/schedule-2026-12-30.json", import.meta.url)));
const old = JSON.parse(await readFile(new URL("fixtures/raids-2026-12-30.json", import.meta.url))).page;
let asked = [];
const get = async (url) => {
  asked.push(url);
  if (url.endsWith("manifest.json")) return manifest;
  const page = pages[url.split("/").pop()]; if (!page) throw new Error("404"); return page;
};
const now = (s) => Date.parse(s);
const names = (list, tier, shadow = false) => list.filter((b) => b.tier === tier && b.name.startsWith("Shadow ") === shadow).map((b) => b.name);
const d = await schedule({ get, before: null, now: now("2026-12-29T12:00:00Z") });

test("reads bosses just as ScrapedDuck does", () => {
  // New Year's until the 30th is what ScrapedDuck had, Shadow raids included.
  const list = current(d.lineups, now("2026-12-29T20:00:00Z"));
  for (const b of old) assert.deepEqual(list.find((x) => x.name === b.name && x.tier === b.tier), b, b.name);
  assert.equal(list.length, old.length);
});

test("an event wins over the usual weeks, tier by tier", () => {
  const list = current(d.lineups, now("2026-12-31T02:00:00Z"));
  assert.deepEqual(names(list, "3-Star Raids"), ["Galarian Mr. Mime", "Aggron", "Hisuian Avalugg"]);
  assert.deepEqual(names(list, "5-Star Raids"), ["Tornadus (Therian)", "Thundurus (Therian)", "Landorus (Therian)"]);
  assert.deepEqual(names(list, "Mega Raids"), ["Mega Falinks"]);
  // The event is over, the bosses stay for another day.
  assert.deepEqual(names(current(d.lineups, now("2027-01-05T12:00:00Z")), "5-Star Raids").length, 3);
});

test("a Raid Day is on top of the week's bosses, for its hours", () => {
  const list = current(d.lineups, now("2027-01-09T15:00:00Z"));
  assert.deepEqual([names(list, "Super Mega Raids"), names(list, "Mega Raids"), names(list, "5-Star Raids", true)], [["Mega Froslass"], ["Mega Latios"], ["Shadow Palkia"]]);
  assert.deepEqual(names(current(d.lineups, now("2027-01-09T13:00:00Z")), "Super Mega Raids"), []);
});

test("the last bosses stay between lineups", () => {
  assert.deepEqual(names(current(d.lineups, now("2027-01-13T03:00:00Z")), "Mega Raids"), ["Mega Latios"]);
  assert.deepEqual(names(current(d.lineups, now("2027-01-13T06:00:00Z")), "Mega Raids"), ["Mega Latias"]);
});

test("times are local, and pages are read again only when something changed", async () => {
  assert.equal(d.lineups.find((l) => l.id === "mega-latios-january-2027").start, "2027-01-06T06:00");
  asked = []; const again = await schedule({ get, before: d, now: now("2026-12-29T15:00:00Z") });
  assert.equal(asked.length, 1); assert.deepEqual(again, d);
  asked = []; await schedule({ get, before: d, now: now("2026-12-30T15:00:00Z") }); assert.ok(asked.length > 5);
  const down = await schedule({ get: async (u) => { if (u.endsWith("json")) return manifest; throw new Error("503"); }, before: d, now: now("2026-12-30T15:00:00Z") });
  assert.ok(down.lineups.every((l) => l.bosses.length));
});
