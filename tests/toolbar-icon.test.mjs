import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { setImmediate as flush } from "node:timers/promises";

import { createProgressIcon } from "../extension/lib/toolbar-icon.js";

const REGULAR = 1;
const PRIVATE = 2;
const HALF = createProgressIcon(0.5);
const FULL = createProgressIcon(1);

const active = (id, bytesReceived, totalBytes = 100, incognito = false) => ({
  id, bytesReceived, totalBytes, incognito, state: "in_progress", filename: `/tmp/${id}.zip`, startTime: "2026-01-01",
});

const startedNow = (item) => ({ ...item, startTime: new Date().toISOString() });

async function openBackground(t, { showProgress } = {}) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const page = {
    downloads: [], searches: 0, stored: showProgress === undefined ? {} : { showProgress },
    windows: [{ id: REGULAR, incognito: false }, { id: PRIVATE, incognito: true }],
    icons: {}, changes: [], listeners: {},
  };
  const event = (name) => ({ addListener: (fn) => { page.listeners[name] = fn; } });
  globalThis.browser = {
    action: { setIcon: async ({ windowId, path }) => {
      if (windowId === page.closed) throw new Error("Invalid window ID");
      page.icons[windowId] = path;
      page.changes.push(windowId);
    } },
    downloads: {
      search: async ({ state }) => { page.searches++; return page.downloads.filter((item) => item.state === state); },
      onCreated: event("created"), onChanged: event("changed"), onErased: event("erased"),
    },
    storage: { local: { get: async () => page.stored, onChanged: event("settings") } },
    windows: { getAll: async () => page.windows },
  };
  t.after(() => { delete globalThis.browser; });
  page.wait = async (ms = 500) => { t.mock.timers.tick(ms); await flush(); };
  const { startProgressIcon } = await import("../extension/lib/toolbar-icon.js?" + t.name);
  startProgressIcon();
  await page.wait();
  page.changes.length = 0;
  return page;
}

test("the filled icon has the same shape as the normal one", async () => {
  const [, shape] = decodeURIComponent(FULL).match(/<path d="(.+?)"/);
  for (const theme of ["light", "dark"]) {
    const svg = await readFile(new URL(`../extension/icons/toolbar-${theme}.svg`, import.meta.url), "utf8");
    assert.ok(svg.includes(shape) && svg.includes(svg.match(/stroke="(.+?)"/)[1]));
    assert.ok(decodeURIComponent(FULL).includes(svg.match(/stroke="(.+?)"/)[1]), "uses the toolbar's own color");
  }
});

test("the icon fills while a file downloads, then returns to normal", async (t) => {
  const page = await openBackground(t);
  page.downloads = [active(1, 50)];
  page.listeners.created(page.downloads[0]);
  await page.wait();
  assert.equal(page.icons[REGULAR], HALF);
  assert.equal(page.icons[PRIVATE], null, "a private window does not show a regular download");

  page.downloads = [];
  page.listeners.changed({ id: 1, state: { current: "complete" } });
  await page.wait();
  assert.equal(page.icons[REGULAR], FULL);
  await page.wait(900);
  assert.equal(page.icons[REGULAR], FULL, "stays long enough to notice");
  await page.wait(100);
  assert.equal(page.icons[REGULAR], null);

  const { searches } = page;
  await page.wait(60000);
  assert.equal(page.searches, searches, "nothing runs when nothing is downloading");
});

test("private downloads fill only the icon in private windows", async (t) => {
  const page = await openBackground(t);
  page.downloads = [active(1, 50, 100, true)];
  page.listeners.created(page.downloads[0]);
  await page.wait();
  assert.equal(page.icons[PRIVATE], HALF);
  assert.equal(page.icons[REGULAR], null);
});

test("a download too short to notice leaves the icon alone", async (t) => {
  const page = await openBackground(t);
  page.downloads = [active(1, 50)];
  page.listeners.created(page.downloads[0]);
  await page.wait(200);
  page.downloads = [];
  page.listeners.changed({ id: 1, state: { current: "complete" } });
  await page.wait(300);
  await page.wait(2000);
  assert.deepEqual(page.changes, []);
});

test("a finished file stays in the total, so the icon does not empty", async (t) => {
  const page = await openBackground(t);
  page.downloads = [active(1, 90), active(2, 0)];
  page.listeners.created(page.downloads[0]);
  await page.wait();
  page.downloads = [active(2, 0)];
  page.listeners.changed({ id: 1, state: { current: "complete" } });
  await page.wait();
  assert.equal(page.icons[REGULAR], HALF);
});

test("a canceled file leaves the total, and the icon does not look finished", async (t) => {
  const page = await openBackground(t);
  page.downloads = [active(1, 0), active(2, 50)];
  page.listeners.created(page.downloads[0]);
  await page.wait();
  page.downloads = [active(2, 50)];
  page.listeners.changed({ id: 1, state: { current: "interrupted" } });
  await page.wait();
  assert.equal(page.icons[REGULAR], HALF);
  page.downloads = [];
  page.listeners.changed({ id: 2, state: { current: "interrupted" } });
  await page.wait();
  assert.equal(page.icons[REGULAR], null);
});

test("small steps and unknown sizes do not redraw the icon each time", async (t) => {
  const page = await openBackground(t);
  page.downloads = [active(1, 5000, 10000)];
  page.listeners.created(page.downloads[0]);
  for (let i = 0; i < 5; i++) {
    await page.wait();
    page.downloads = [active(1, 5000 + i, 10000)];
  }
  assert.deepEqual(page.changes, [REGULAR]);
  page.downloads = [active(1, 5000, -1)];
  await page.wait();
  assert.equal(page.icons[REGULAR], createProgressIcon(null));
});

test("a new window shows the progress, and a closed one is ignored", async (t) => {
  const page = await openBackground(t);
  page.downloads = [active(1, 50)];
  page.listeners.created(page.downloads[0]);
  await page.wait();
  page.closed = 7;
  page.windows = [{ id: 7, incognito: false }, { id: 8, incognito: false }, ...page.windows];
  await page.wait();
  assert.equal(page.icons[8], HALF);
});

test("the setting turns the progress off and on at once", async (t) => {
  const page = await openBackground(t, { showProgress: false });
  page.downloads = [active(1, 50)];
  page.listeners.created(page.downloads[0]);
  await page.wait();
  assert.deepEqual(page.changes, []);
  page.stored = { showProgress: true };
  page.listeners.settings({ showProgress: {} });
  await page.wait();
  assert.equal(page.icons[REGULAR], HALF);
  page.stored = { showProgress: false };
  page.listeners.settings({ showProgress: {} });
  await page.wait();
  assert.equal(page.icons[REGULAR], null);
});

test("a short download does not flash the icon when a check happens to see it", async (t) => {
  const page = await openBackground(t);
  page.downloads = [startedNow(active(1, 50))];
  page.listeners.created(page.downloads[0]);
  await page.wait();
  page.downloads = [];
  page.listeners.changed({ id: 1, state: { current: "complete" } });
  await page.wait();
  await page.wait(1000);
  assert.deepEqual(page.changes, []);
});

test("a download erased from the history does not look finished", async (t) => {
  const page = await openBackground(t);
  page.downloads = [active(1, 50)];
  page.listeners.created(page.downloads[0]);
  await page.wait();
  page.downloads = [];
  page.listeners.erased(1);
  await page.wait();
  assert.equal(page.icons[REGULAR], null);
});

test("a failed check does not leave the icon filled", async (t) => {
  t.mock.method(console, "error", () => {});
  const page = await openBackground(t);
  page.downloads = [active(1, 50)];
  page.listeners.created(page.downloads[0]);
  await page.wait();
  const { getAll } = browser.windows;
  browser.windows.getAll = async () => { throw new Error("unavailable"); };
  page.downloads = [];
  page.listeners.changed({ id: 1, state: { current: "interrupted" } });
  await page.wait();
  assert.equal(page.icons[REGULAR], HALF);
  browser.windows.getAll = getAll;
  await page.wait();
  assert.equal(page.icons[REGULAR], null);
});
