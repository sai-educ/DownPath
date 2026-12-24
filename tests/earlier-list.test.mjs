import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { setImmediate as flush } from "node:timers/promises";

const item = (id, name) => ({ session: "before", id, path: "/tmp/" + name, startTime: new Date(2026, 0, id).toISOString() });
const STORED = [item(3, "notes.txt"), item(2, "photo.png"), item(1, "report.pdf")];

function element(values = {}) {
  return { hidden: true, children: [], replaceChildren(...rows) { this.children = rows; }, addEventListener(name, fn) { this[name] = fn; }, ...values };
}

async function openList(t, { local = { rememberPaths: true, remembered: STORED }, isPrivate = false, search = null } = {}) {
  const elements = { earlier: element(), "earlier-title": element(), search };
  const page = { ...elements, changes: 0, local };
  globalThis.document = { getElementById: (id) => elements[id] };
  globalThis.browser = {
    extension: { inIncognitoContext: isPrivate },
    storage: {
      local: {
        get: async (key) => Object.fromEntries([key].flat().map((name) => [name, page.local[name]])),
        onChanged: { addListener: (listener) => { page.changeStorage = listener; } },
      },
      session: { get: async () => ({ sessionId: "now" }) },
    },
  };
  const { createEarlierList } = await import("../extension/lib/earlier-list.js?" + encodeURIComponent(t.name));
  page.list = createEarlierList({ createRow: (entry) => ({ entry }), onChange: () => { page.changes++; } });
  await page.list.start();
  page.names = () => elements.earlier.children.map(({ entry }) => entry.name);
  return page;
}

afterEach(() => { delete globalThis.browser; delete globalThis.document; });

test("shows as many earlier paths as there is room for, newest first", async (t) => {
  const page = await openList(t);
  assert.deepEqual(page.names(), [], "no room until the list above says so");
  assert.equal(page.earlier.hidden, true);
  page.list.setRoom(2);
  assert.deepEqual(page.names(), ["notes.txt", "photo.png"]);
  assert.deepEqual([page.earlier.hidden, page["earlier-title"].hidden, page.list.hasRows()], [false, false, true]);
  page.list.setRoom(Infinity);
  assert.deepEqual(page.names(), ["notes.txt", "photo.png", "report.pdf"]);
  page.list.setRoom(0);
  assert.deepEqual([page.earlier.hidden, page["earlier-title"].hidden, page.list.hasRows()], [true, true, false]);
  assert.equal(page.changes, 2, "once for the first row, once for the last");
});

test("keeps its rows when nothing about them changed", async (t) => {
  const page = await openList(t);
  page.list.setRoom(5);
  const rows = page.earlier.children;
  await page.changeStorage({ pathFormat: {} });
  page.list.setRoom(5);
  assert.equal(page.earlier.children, rows);
});

test("follows the remembered paths as they change", async (t) => {
  const page = await openList(t);
  page.list.setRoom(5);
  page.local = { rememberPaths: true, remembered: STORED.slice(1) };
  await page.changeStorage({ remembered: {} });
  assert.deepEqual(page.names(), ["photo.png", "report.pdf"]);
  page.local = { rememberPaths: false };
  await page.changeStorage({ rememberPaths: {} });
  assert.deepEqual(page.names(), []);
});

test("the search box filters earlier paths too", async (t) => {
  const search = element({ value: "" });
  const page = await openList(t, { search });
  page.list.setRoom(Infinity);
  search.value = "type:image";
  search.input();
  assert.deepEqual(page.names(), ["photo.png"]);
});

test("a private window never shows remembered paths", async (t) => {
  const page = await openList(t, { isPrivate: true });
  page.list.setRoom(Infinity);
  await flush();
  assert.deepEqual(page.names(), []);
  assert.equal(page.list.hasRows(), false);
});

test("a page without the list still works", async (t) => {
  const page = await openList(t);
  delete globalThis.document;
  globalThis.document = { getElementById: () => null };
  const { createEarlierList } = await import("../extension/lib/earlier-list.js?missing");
  const list = createEarlierList({ createRow: () => assert.fail("made a row"), onChange() {} });
  await list.start();
  list.setRoom(3);
  assert.equal(list.hasRows(), false);
  assert.equal(page.changes, 0);
});
