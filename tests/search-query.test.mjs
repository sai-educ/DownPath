import assert from "node:assert/strict";
import { test } from "node:test";

import { filterEntries, isEmptyQuery, matchesQuery, parseQuery } from "../extension/lib/search-query.js";

const NOW = new Date(2026, 11, 24, 15, 30);
const day = (year, month, date) => new Date(year, month - 1, date).getTime();
const parse = (text) => parseQuery(text, NOW);

test("words find names, and filters are taken out of them", () => {
  assert.deepEqual(parse("  My  type:PDF Report site:www.GitHub.com "), {
    name: "my report", types: ["pdf"], site: "github.com", after: null, before: null, problem: "",
  });
  assert.equal(isEmptyQuery(parse("   ")), true);
  assert.equal(isEmptyQuery(parse("type:pdf")), false);
});

test("reads several file types, with or without a dot", () => {
  assert.deepEqual(parse("type:pdf,.png type:image").types, ["pdf", "png", "image"]);
});

test("reads dates as local days", () => {
  assert.equal(parse("after:2026-12-01").after, day(2026, 12, 1));
  assert.equal(parse("before:2026-1-5").before, day(2026, 1, 5));
  assert.equal(parse("after:today").after, day(2026, 12, 24));
  assert.equal(parse("after:yesterday").after, day(2026, 12, 23));
  assert.equal(parse("after:30d").after, day(2026, 11, 24));
});

test("says what to change in a filter it cannot read", () => {
  assert.match(parse("after:banana").problem, /cannot read the date in “after:banana”/);
  assert.match(parse("before:2026-02-31").problem, /before:2026-02-31/);
  assert.match(parse("type:").problem, /needs a file type/);
  assert.match(parse("site:").problem, /needs a website/);
  assert.equal(parse("report after:banana").name, "report");
});

test("a word with a colon that is not a filter is part of the name", () => {
  assert.deepEqual(parse("notes:final").name, "notes:final");
});

const FILE = { name: "Résumé.PDF", startTime: new Date(2026, 11, 10, 9).toISOString(), website: "docs.example.com" };

test("matches the name, the type, the website and the day together", () => {
  const matches = (text) => matchesQuery(FILE, parse(text));
  assert.equal(matches("r\u00e9sum\u00e9"), true);
  assert.equal(matches("re\u0301sume\u0301"), true);
  assert.equal(matches("type:pdf"), true);
  assert.equal(matches("type:document,pdf"), true);
  assert.equal(matches("type:image"), false);
  assert.equal(matches("site:example.com"), true);
  assert.equal(matches("site:other.example"), false);
  assert.equal(matches("after:2026-12-10"), true);
  assert.equal(matches("after:2026-12-11"), false);
  assert.equal(matches("before:2026-12-10"), false);
  assert.equal(matches("before:2026-12-11"), true);
  assert.equal(matches("résumé type:pdf site:docs after:2026-12-01 before:today"), true);
  assert.equal(matches("report type:pdf"), false);
});

test("a kind covers every extension in it", () => {
  for (const name of ["a.png", "b.JPG", "c.webp"]) assert.equal(matchesQuery({ name, startTime: "" }, parse("type:image")), true);
});

test("a download with no known website matches no site", () => {
  assert.equal(matchesQuery({ name: "a.pdf", startTime: FILE.startTime }, parse("site:example")), false);
});

test("an empty search keeps the same list", () => {
  const entries = [FILE];
  assert.equal(filterEntries(entries, "  ", NOW), entries);
  assert.deepEqual(filterEntries(entries, "type:zip", NOW), []);
});
