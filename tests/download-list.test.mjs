import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as flush } from "node:timers/promises";

function listPage(t, searchDownloads) {
  const listeners = {};
  const event = (name) => ({ addListener: (fn) => { listeners[name] = fn; } });
  const element = () => ({
    dataset: {}, classList: { toggle() {} }, focus() {}, prepend() {}, append() {},
    setAttribute() {}, querySelector: () => element(), addEventListener() {},
  });
  const elements = {
    list: { ...element(), children: [], replaceChildren(...rows) { this.children = rows; } },
    search: { ...element(), value: "", addEventListener: (key, fn) => { listeners[key] = fn; } },
    "load-more": { ...element(), addEventListener: (_, fn) => { listeners.more = fn; } },
    message: element(), format: element(), status: element(),
    row: { content: { cloneNode: () => ({ firstElementChild: element() }) } },
  };
  globalThis.document = {
    getElementById: (id) => elements[id], createElement: element, addEventListener() {},
    documentElement: element(),
  };
  globalThis.browser = {
    extension: { inIncognitoContext: false },
    downloads: { search: searchDownloads, onChanged: event("change"), onErased: event("erase") },
    storage: {
      local: { get: async () => ({}), onChanged: event("settings") },
      session: { onChanged: event("icons") },
    },
    permissions: { contains: async () => false, onAdded: event("grant"), onRemoved: event("revoke") },
  };
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.after(() => { delete globalThis.browser; delete globalThis.document; });
  return { ...elements, listeners };
}

const item = (id) => ({
  id, filename: "/tmp/Report" + id + ".txt", incognito: false, exists: true,
  startTime: "2026-01-01", url: "https://news.example/file",
});

test("a slow earlier refresh cannot resurrect an erased download", async (t) => {
  const pending = Promise.withResolvers();
  const results = [[item(1)], pending.promise, []];
  const { list, listeners } = listPage(t, async () => results.shift());
  const { startDownloadList } = await import("../extension/lib/download-list.js?race");
  await startDownloadList();
  assert.equal(list.children.length, 1);
  listeners.change({ state: { current: "complete" } });
  t.mock.timers.tick(200);
  await flush();
  listeners.erase(1);
  t.mock.timers.tick(200);
  await flush();
  assert.equal(list.children.length, 0);
  pending.resolve([item(1)]);
  await flush();
  assert.equal(list.children.length, 0);
});

test("large lists render in batches, reuse rows, and ignore progress updates", async (t) => {
  const history = Array.from({ length: 2000 }, (_, id) => item(id));
  let queries = 0;
  const { list, listeners, search } = listPage(t, async () => { queries++; return history; });
  const { startDownloadList } = await import("../extension/lib/download-list.js?search");
  await startDownloadList();
  const first = list.children[0];
  assert.ok(first && list.children.length <= 100);
  for (const value of ["r", "re", "rep"]) {
    search.value = value;
    listeners.input();
    listeners.change({ state: { current: "in_progress" } });
  }
  t.mock.timers.tick(200);
  await flush();
  assert.equal(list.children[0], first);
  assert.equal(queries, 1);
  listeners.more();
  assert.equal(list.children.length, 150);
  assert.equal(list.children[0], first);
  search.value = "Report1999";
  listeners.input();
  t.mock.timers.tick(200);
  await flush();
  assert.deepEqual(list.children.map((row) => row.dataset.id), [1999]);
});
