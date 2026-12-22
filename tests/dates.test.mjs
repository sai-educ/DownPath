import assert from "node:assert/strict";
import { test } from "node:test";

import { formatDate, formatShortDate } from "../extension/lib/dates.js";

const NOW = new Date(2026, 11, 22, 18, 0);
const TODAY = new Date(2026, 11, 22, 13, 5);
const YESTERDAY = new Date(2026, 11, 21, 9, 30);

// Newer systems put a narrow space before "PM".
const plain = (text) => text.replaceAll("\u202f", " ");

test("shows the date and the time", () => {
  assert.equal(plain(formatDate(TODAY, "en-US")), "Dec 22, 1:05 PM");
});

test("the short form shows the time today and the date before that", () => {
  assert.equal(plain(formatShortDate(TODAY, NOW, "en-US")), "1:05 PM");
  assert.equal(formatShortDate(YESTERDAY, NOW, "en-US"), "Dec 21");
});
