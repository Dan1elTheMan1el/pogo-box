// node --test test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { matcher, range, searchContext } from "../c/search.js";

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
