// node --test test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { matcher, range, searchContext } from "../c/search.js";
import { GAME_LIMIT, selectionSearch } from "../c/selection.js";

test("ranges match the app's", () => {
  assert.deepEqual(range("1500"), [1500, 1500]);
  assert.deepEqual(range("-1500"), [0, 1500]);
  assert.deepEqual(range("3000-"), [3000, Infinity]);
  assert.deepEqual(range("2500-1501"), [1501, 2500]);
  assert.deepEqual(range("5-0"), [5, Infinity]);
  assert.equal(range("x"), null);
});

// Made-up collection, written by the app's CollectionShareTest: the payload and the app's own count for each search.
const fixture = new URL("./fixtures/", import.meta.url);
const data = JSON.parse(gunzipSync(readFileSync(new URL("share.json.gz", fixture))).toString("utf8"));
const expected = JSON.parse(readFileSync(new URL("expected.json", fixture), "utf8"));
const ctx = searchContext(data, expected.now);

test("the page's search finds what the app finds", () => {
  const wrong = [];
  for (const [q, n] of Object.entries(expected.counts)) {
    const got = data.p.filter(matcher(q, ctx)).length;
    if (got !== n) wrong.push(`${q}: page ${got}, app ${n}`);
  }
  assert.deepEqual(wrong, []);
});

test("links from before the costume flag still search", () => {
  const old = searchContext({ ...data, flags: data.flags.filter((f) => f !== "costume") }, expected.now);
  assert.equal(data.p.filter(matcher("costume", old)).length, data.p.filter((p) => p.c).length);
});

test("copied searches find the picks, and say so honestly", () => {
  let seed = 5;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const some = (n) => Array.from({ length: n }, () => data.p[Math.floor(random() * data.p.length)]);
  const groups = [
    ...Array.from({ length: 12 }, () => some(1)), ...Array.from({ length: 6 }, () => some(6)), some(40), data.p.filter((p) => p.s), data.p.filter((p) => p.d === 25 || p.d === 133),
    data.p.filter((p) => p.iv[0] + p.iv[1] + p.iv[2] === 45), data.p.slice(0, -3),
  ].map((g) => [...new Set(g)]);
  let exact = 0;
  for (const picked of groups) {
    const r = selectionSearch(picked, ctx);
    const found = new Set(data.p.filter(matcher(r.text, ctx)));
    for (const p of picked) assert.ok(found.has(p), r.text);
    // Never more than it admits to.
    assert.ok(found.size - picked.length <= r.others, `${r.text}: ${found.size - picked.length} others, said ${r.others}`);
    assert.ok(r.text.length <= GAME_LIMIT);
    if (r.others === 0 && !r.needs) exact++;
  }
  assert.equal(exact, groups.length);
});

test("copied searches don't use what wasn't shared", () => {
  const bare = { ...data, fields: [], p: data.p.map(({ d, cp, hp, lv, g, a, s, c, t, rg }) => ({ d, cp, hp, lv, g, a, s, c, t, rg })) };
  const c = searchContext(bare, expected.now);
  const r = selectionSearch(bare.p.slice(10, 30), c);
  assert.doesNotMatch(r.text, /attack|defense|\dhp|\*|year|age|xxl|@|#/);
  assert.ok(bare.p.slice(10, 30).every(matcher(r.text, c)));
});
