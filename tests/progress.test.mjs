import assert from "node:assert/strict";
import { test } from "node:test";

import { addSample, combineProgress, describeProgress, formatBytes, measureSpeed } from "../extension/lib/progress.js";

const MB = 1024 * 1024;

test("formats sizes with a short number and unit", () => {
  const cases = [
    [0, "0 B"], [999, "999 B"], [1000, "1 KB"], [1536, "1.5 KB"], [72.4 * MB, "72 MB"], [999.7 * MB, "1 GB"], [1000 * MB, "1 GB"], [9.97 * MB, "10 MB"], [2.5 * 1024 * MB, "2.5 GB"],
    [5000 * 1024 * 1024 * MB, "5,000 TB"],
  ];
  for (const [bytes, text] of cases) assert.equal(formatBytes(bytes), text);
});

test("describes the amount, speed and time left", () => {
  const describe = (received, total, speed) => Object.values(describeProgress({ received: received * MB, total: total * MB }, speed && speed * MB));
  assert.deepEqual(describe(72, 120, 5.2), ["72 of 120 MB", "5.2 MB/s", "10 s left"]);
  assert.deepEqual(describe(72, 1200, 1), ["72 MB of 1.2 GB", "1 MB/s", "19 min left"]);
  assert.deepEqual(describe(0, 9000, 1), ["0 B of 8.8 GB", "1 MB/s", "2 h 30 min left"]);
  assert.deepEqual(describe(0, 900000, 1), ["0 B of 879 GB", "1 MB/s", "More than a day left"]);
  assert.deepEqual(describe(0, 7180, 1)[2], "2 h left");
  assert.deepEqual(describe(0, 3599, 1)[2], "1 h left");
  assert.deepEqual(describe(0, 59.5, 1)[2], "1 min left");
  assert.deepEqual(describe(72, 120, null), ["72 of 120 MB", "", ""]);
  assert.deepEqual(describe(72, 120, 0), ["72 of 120 MB", "0 B/s", ""]);
});

test("does not guess the time left when the size is unknown", () => {
  for (const total of [-1, 0]) {
    assert.deepEqual(describeProgress({ received: 38 * MB, total }, 2 * MB), { amount: "38 MB", speed: "2 MB/s", left: "Size unknown" });
  }
});

test("says when only the last step is left", () => {
  assert.deepEqual(describeProgress({ received: 5, total: 5 }, 100), { amount: "Finishing…", speed: "", left: "" });
});

const sampleAll = (values) => values.reduce((samples, [time, received]) => addSample(samples, { time, received }), []);

test("measures the recent speed, not the average since the start", () => {
  const fast = Array.from({ length: 20 }, (_, i) => [i * 500, i * 1000]);
  const slow = Array.from({ length: 20 }, (_, i) => [10000 + i * 500, 20000 + i * 100]);
  assert.equal(measureSpeed(sampleAll(fast)), 2000);
  assert.equal(measureSpeed(sampleAll([...fast, ...slow])), 200);
});

test("waits for enough time to measure, and starts again when a download restarts", () => {
  assert.equal(measureSpeed([]), null);
  assert.equal(measureSpeed(sampleAll([[0, 0], [500, 900]])), null);
  assert.equal(measureSpeed(sampleAll([[0, 0], [1000, 900], [1500, 10]])), null);
  assert.equal(measureSpeed(sampleAll([[0, 5], [1000, 5]])), 0);
});

test("combines downloads by size, and ignores those of unknown size", () => {
  assert.equal(combineProgress([{ received: 50, total: 100 }, { received: 0, total: 300 }]), 0.125);
  assert.equal(combineProgress([{ received: 50, total: 100 }, { received: 9, total: -1 }]), 0.5);
  assert.equal(combineProgress([{ received: 9, total: -1 }]), null);
  assert.equal(combineProgress([{ received: 200, total: 100 }]), 1);
});
