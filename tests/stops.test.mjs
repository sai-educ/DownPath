import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { RETRY_WINDOW_MS, forgetStop, hasStopped, loadRecentStops, rememberStop } from "../extension/lib/stops.js";

function storage(session = {}) {
  globalThis.browser = { storage: { session: {
    get: async (key) => ({ [key]: session[key] }),
    set: async (values) => { Object.assign(session, values); },
  } } };
  return session;
}

afterEach(() => { delete globalThis.browser; });

const NOW = 1_800_000_000_000;

test("tells a stop from a pause and from a new start", () => {
  const interrupted = { current: "interrupted" };
  assert.equal(hasStopped({ state: interrupted }), true, "canceled or failed");
  assert.equal(hasStopped({ state: interrupted, paused: { current: false } }), true);
  assert.equal(hasStopped({ state: interrupted, paused: { current: true } }), false, "paused");
  assert.equal(hasStopped({ paused: { current: false }, canResume: { current: false } }), true, "canceled while paused");
  assert.equal(hasStopped({ state: { current: "in_progress" }, paused: { current: false } }), false, "resumed");
  assert.equal(hasStopped({ state: { current: "complete" } }), false);
  assert.equal(hasStopped({ exists: { current: false } }), false);
});

test("lists the downloads that stopped in the last half hour", async () => {
  storage();
  await rememberStop(1, NOW - RETRY_WINDOW_MS - 1);
  await rememberStop(2, NOW - 60_000);
  await rememberStop(3, NOW);
  assert.deepEqual([...await loadRecentStops(NOW)], [2, 3]);
});

test("a download that stops again counts from the later time, and one that is erased is forgotten", async () => {
  const session = storage();
  await Promise.all([rememberStop(1, NOW), rememberStop(2, NOW), rememberStop(1, NOW + 5)]);
  assert.deepEqual(session.stops, [[2, NOW], [1, NOW + 5]]);
  await forgetStop(2, NOW + 5);
  assert.deepEqual([...await loadRecentStops(NOW + 5)], [1]);
});

test("keeps a short list, and ignores stored values that are not stops", async () => {
  const session = storage({ stops: [[1, NOW], "x", [2, "then"], [3, NOW + 60_000], null] });
  assert.deepEqual([...await loadRecentStops(NOW)], [1], "a time in the future is not trusted");
  for (let id = 10; id < 40; id++) await rememberStop(id, NOW);
  assert.equal(session.stops.length, 20);
  assert.equal(session.stops.at(-1)[0], 39);
  storage({ stops: "none" });
  assert.deepEqual([...await loadRecentStops(NOW)], []);
});
