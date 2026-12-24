import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as flush } from "node:timers/promises";

import { fakeBrowser } from "./download-fixture.mjs";

function listPage(t, searchDownloads) {
  const listeners = {};
  const event = (name) => ({ addListener: (fn) => { listeners[name] = fn; } });
  const element = () => ({
    dataset: {}, contains(target) { return target === this; }, classList: { toggle() {} }, focus() {}, prepend() {}, append() {},
    setAttribute() {}, querySelector: () => element(), addEventListener() {},
  });
  const elements = {
    list: { ...element(), style: {}, getBoundingClientRect: () => ({ top: 0 }), children: [], replaceChildren(...rows) { this.children = rows; } },
    search: { ...element(), value: "", addEventListener: (key, fn) => { listeners[key] = fn; } },
    "load-more": { ...element(), addEventListener: (_, fn) => { listeners.more = fn; } },
    message: element(), format: element(), status: element(),
    row: { content: { cloneNode: () => ({ firstElementChild: element() }) } },
  };
  globalThis.window = {
    innerHeight: 800,
    addEventListener: (name, cb) => { listeners[name] = cb; },
    requestAnimationFrame: fn => fn(),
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
      session: { get: async () => ({}), onChanged: event("icons") },
    },
    permissions: { contains: async () => false, onAdded: event("grant"), onRemoved: event("revoke") },
  };
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.after(() => { delete globalThis.browser; delete globalThis.document; delete globalThis.window; });
  return { ...elements, listeners };
}

const item = (id) => ({
  id, filename: "/tmp/Report" + id + ".txt", incognito: false, exists: true,
  state: "complete", startTime: new Date(1700000000000 - id).toISOString(), url: "https://news.example/file",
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
  const fixture = fakeBrowser(history);
  const { list, listeners, search } = listPage(t, fixture.downloads.search);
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
  assert.deepEqual(fixture.requests.map(q => q.count), [76, 76]);
  await listeners.more();
  assert.ok(list.children.length <= 75);
  assert.ok(list.children.some(row => row.dataset.id === 75));
  assert.equal(fixture.requests.length, 3);
  search.value = "Report1999";
  listeners.input();
  t.mock.timers.tick(200);
  await flush();
  assert.deepEqual(list.children.map((row) => row.dataset.id), [1999]);
});

test("unavailable settings block plain text copy and drag until format selection", async (t) => {
  const { list, message, format, row } = listPage(t, async () => [item(1)]);
  browser.storage.local.get = async key => {
    if (key === "pathFormat") throw new Error("unavailable");
    return {};
  };
  const events = {};
  const clone = row.content.cloneNode;
  row.content.cloneNode = () => {
    const node = clone();
    const li = node.firstElementChild;
    li.addEventListener = (name, fn) => { events[name] = fn; };
    const button = { ...li };
    const find = li.querySelector;
    li.querySelector = selector => selector === ".copy" ? button : find();
    return node;
  };
  const { startDownloadList } = await import("../extension/lib/download-list.js?settings");
  await startDownloadList();
  assert.equal(list.children.length, 1);
  assert.equal(format.value, "");
  assert.match(message.textContent, /format/i);
  let cancelled = false;
  events.dragstart({ preventDefault: () => { cancelled = true; } });
  assert.equal(cancelled, true);
  await events.click();
  assert.match(message.textContent, /format/i);
});

test("live changes after ten pages only query changed downloads and keep the cursor", async (t) => {
  const history = Array.from({ length: 1000 }, (_, id) => item(id));
  const fixture = fakeBrowser(history);
  const { list, listeners } = listPage(t, fixture.downloads.search);
  const { startDownloadList } = await import("../extension/lib/download-list.js?deep");
  await startDownloadList();
  for (let i = 1; i < 10; i++) await listeners.more();
  fixture.requests.length = 0;
  history[713].filename = "/tmp/changed.txt";
  listeners.change({ id: 713, filename: { current: history[713].filename } });
  const newest = { ...item(1001), startTime: new Date(1700000001000).toISOString() };
  history.push(newest);
  listeners.change({ id: newest.id, state: { current: "complete" } });
  history.splice(714, 1);
  listeners.erase(714);
  t.mock.timers.tick(100);
  await flush();
  assert.deepEqual(fixture.requests.map(q => q.count), [1, 1]);
  assert.equal(list.children[0].dataset.id, newest.id);
  list.getBoundingClientRect = () => ({ top: -700 * 92 });
  listeners.scroll();
  assert.match(list.children.find(row => row.dataset.id === 713).title, /changed\.txt/);
  assert.ok(!list.children.some(row => row.dataset.id === 714));
  await listeners.more();
  assert.ok(list.children.some(row => row.dataset.id === 750));
});

test("a stale icon notification cannot restore images after permission removal", async (t) => {
  const { list, listeners } = listPage(t, async () => [item(1)]);
  const { startDownloadList } = await import("../extension/lib/download-list.js?icons");
  await startDownloadList();
  const first = list.children[0];
  const permission = Promise.withResolvers();
  browser.permissions.contains = () => permission.promise;
  const applying = listeners.icons({ "icon:news.example": { newValue: "data:image/png;base64,AAAA" } });
  listeners.revoke({ permissions: ["tabs"] });
  permission.resolve(true);
  await applying;
  assert.equal(list.children[0], first);
  await listeners.icons({ "icon:news.example": { newValue: "https://news.example/icon.png" } });
  assert.equal(list.children[0], first);
});

test("row actions ignore Copy path and open only available files on primary click", async (t) => {
  const { list, row, message } = listPage(t, async () => [item(42), { ...item(43), exists: false }]);
  const opens = [];
  browser.downloads.open = async id => opens.push(id);
  const clone = row.content.cloneNode;
  row.content.cloneNode = () => {
    const node = clone();
    const li = node.firstElementChild;
    const find = li.querySelector;
    li.copy = find(".copy");
    li.querySelector = selector => selector === ".copy" ? li.copy : find(selector);
    li.addEventListener = (name, fn) => { li[name] = fn; };
    return node;
  };
  const { startDownloadList } = await import("../extension/lib/download-list.js?actions");
  await startDownloadList({ maxRows: 5 });
  const [target, missing] = list.children;
  await target.click({ target, button: 0 });
  await target.click({ target, button: 2 });
  await target.click({ target: target.copy, button: 0 });
  target.contextmenu({ target: target.copy, preventDefault: () => assert.fail("intercepted Copy path") });
  await missing.click({ target: missing, button: 0 });
  assert.match(message.textContent, /moved or deleted/);
  assert.deepEqual(opens, [42]);
  browser.downloads.open = async () => { throw new Error("unavailable"); };
  await target.click({ target, button: 0 });
  assert.match(message.textContent, /could not open/i);
});
