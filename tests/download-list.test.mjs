import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as flush } from "node:timers/promises";

import { fakeBrowser } from "./download-fixture.mjs";

Object.defineProperty(globalThis, "navigator", { value: { clipboard: { writeText: async () => {} } } });

function listPage(t, searchDownloads, { isPopup = false } = {}) {
  const listeners = {};
  // Like a browser, call every listener of an event.
  const listen = (name, fn) => {
    const earlier = listeners[name];
    listeners[name] = earlier ? (...args) => Promise.all([earlier(...args), fn(...args)]) : fn;
  };
  const event = (name) => ({ addListener: (fn) => listen(name, fn) });
  const element = () => ({
    dataset: {}, contains(target) { return target === this; }, classList: { toggle() {}, remove() {} }, focus() {}, prepend() {}, append() {},
    setAttribute() {}, querySelector: () => element(), addEventListener() {},
  });
  const elements = {
    list: { ...element(), style: {}, getBoundingClientRect: () => ({ top: 0 }), children: [], replaceChildren(...rows) { this.children = rows; } },
    search: { ...element(), value: "", addEventListener: (key, fn) => { listeners[key] = fn; } },
    "load-more": { ...element(), addEventListener: (_, fn) => { listeners.more = fn; } },
    message: element(), status: element(),
    format: { ...element(), addEventListener: (_, fn) => { listeners.format = fn; } },
    "show-cleared": { ...element(), addEventListener: (_, fn) => { listeners.showCleared = fn; } },
    row: { content: { cloneNode: () => ({ firstElementChild: element() }) } },
  };
  if (isPopup) {
    delete elements.search;
    delete elements["load-more"];
  } else {
    delete elements["show-cleared"];
  }
  globalThis.window = {
    innerHeight: 800,
    addEventListener: (name, cb) => { listeners[name] = cb; },
    requestAnimationFrame: fn => fn(),
  };
  globalThis.document = {
    getElementById: (id) => elements[id], createElement: element, querySelector: () => null,
    addEventListener: listen,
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

const newer = (id) => ({ ...item(id), startTime: new Date(1700000001000 + id).toISOString() });
const complete = (id) => ({ id, state: { current: "complete" } });

test("a steady stream of downloads keeps the list current", async (t) => {
  const history = [item(1)];
  const { list, listeners } = listPage(t, fakeBrowser(history).downloads.search);
  const { startDownloadList } = await import("../extension/lib/download-list.js?stream");
  await startDownloadList();
  for (let id = 1000; id < 1020; id++) {
    history.push(newer(id));
    listeners.change(complete(id));
    t.mock.timers.tick(25); // Less than the delay that waits for a quiet moment.
    await flush();
  }
  assert.ok(list.children.length > 10, `showed ${list.children.length} rows during the stream`);
  t.mock.timers.tick(40);
  await flush();
  assert.equal(list.children.length, 21);
});

test("a change during a slow read keeps that read, then applies the change", async (t) => {
  const slow = Promise.withResolvers();
  const results = [[item(1)], slow.promise, [newer(1001), newer(1000), item(1)]];
  const { list, listeners } = listPage(t, async () => results.shift());
  const { startDownloadList } = await import("../extension/lib/download-list.js?slow");
  await startDownloadList();
  listeners.change(complete(1000));
  t.mock.timers.tick(40);
  await flush();
  listeners.change(complete(1001));
  t.mock.timers.tick(300); // Must not start a second read while the first is running.
  await flush();
  assert.equal(results.length, 1);
  slow.resolve([newer(1000), item(1)]);
  await flush();
  assert.equal(list.children.length, 2);
  t.mock.timers.tick(300);
  await flush();
  assert.deepEqual(list.children.map(row => row.dataset.id), [1001, 1000, 1]);
});

test("Show more works while a change is waiting, and keeps every loaded page", async (t) => {
  const history = Array.from({ length: 300 }, (_, id) => item(id));
  const fixture = fakeBrowser(history);
  const { list, listeners } = listPage(t, fixture.downloads.search);
  const { startDownloadList } = await import("../extension/lib/download-list.js?append");
  await startDownloadList();
  history.push(newer(1000));
  listeners.change(complete(1000));
  await listeners.more();
  assert.ok(list.children.some(row => row.dataset.id === 75));
  fixture.requests.length = 0;
  t.mock.timers.tick(300);
  await flush();
  assert.deepEqual(fixture.requests.map(q => q.count), [1]);
  listeners.scroll();
  assert.equal(list.children[0].dataset.id, 1000);
  await listeners.more();
  assert.ok(list.children.some(row => row.dataset.id === 150));
});

test("cleared downloads can be shown again in the popup", async (t) => {
  const { list, listeners, message, "show-cleared": showCleared } =
    listPage(t, fakeBrowser([item(1), item(2)]).downloads.search, { isPopup: true });
  const saved = { "preview:regular": { id: 1, startTime: item(1).startTime } };
  browser.storage.session.get = async (key) => (key in saved ? { [key]: saved[key] } : {});
  browser.storage.session.remove = async (key) => {
    delete saved[key];
    listeners.icons({ [key]: {} });
  };
  const { startDownloadList } = await import("../extension/lib/download-list.js?cleared");
  await startDownloadList({ maxRows: 5 });
  assert.equal(list.children.length, 0);
  assert.equal(showCleared.hidden, false);
  await listeners.showCleared();
  t.mock.timers.tick(100);
  await flush();
  assert.equal(list.children.length, 2);
  assert.equal(showCleared.hidden, true);
  assert.equal(message.textContent, "");
});

const press = (key, extra) => ({ key, code: "", preventDefault() {}, ...extra });
function recordCopies(t) {
  const copied = [];
  t.mock.method(navigator.clipboard, "writeText", async (text) => { copied.push(text); });
  return copied;
}

test("number keys copy the matching row in the popup", async (t) => {
  const copied = recordCopies(t);
  const popup = listPage(t, fakeBrowser([item(1), item(2)]).downloads.search, { isPopup: true });
  const { startDownloadList } = await import("../extension/lib/download-list.js?digits");
  await startDownloadList({ maxRows: 5 });
  popup.listeners.keydown(press("2"));
  popup.listeners.keydown(press("&", { code: "Digit1" })); // A French keyboard.
  await flush();
  assert.deepEqual(copied, ["/tmp/Report2.txt", "/tmp/Report1.txt"]);

  popup.listeners.keydown(press("3")); // No third row.
  popup.listeners.keydown(press("1", { ctrlKey: true }));
  popup.listeners.keydown(press("!", { code: "Digit1", shiftKey: true }));
  popup.listeners.keydown(press("1", { repeat: true }));
  document.querySelector = () => ({}); // An open menu or confirmation.
  popup.listeners.keydown(press("1"));
  document.querySelector = () => null;
  popup.list.closest = () => popup.list; // Settings are showing.
  popup.listeners.keydown(press("1"));
  await flush();
  assert.equal(copied.length, 2);
});

test("number keys stay free for searching in the full list", async (t) => {
  const copied = recordCopies(t);
  const { listeners } = listPage(t, fakeBrowser([item(1)]).downloads.search);
  const { startDownloadList } = await import("../extension/lib/download-list.js?digits-page");
  await startDownloadList();
  listeners.keydown(press("1"));
  await flush();
  assert.deepEqual(copied, []);
});

// Hold back only the next search, so that something can happen while it runs.
function holdable(search) {
  let gate;
  let shouldHold = false;
  return {
    hold() { gate = Promise.withResolvers(); shouldHold = true; },
    release() { gate.resolve(); },
    search: async (query) => {
      const isHeld = shouldHold;
      shouldHold = false;
      const result = await search(query);
      if (isHeld) await gate.promise;
      return result;
    },
  };
}

test("an erasure during a read of new downloads loses neither change", async (t) => {
  const history = Array.from({ length: 300 }, (_, id) => item(id));
  const fixture = fakeBrowser(history);
  const slow = holdable(fixture.downloads.search);
  const { list, listeners } = listPage(t, slow.search);
  const { startDownloadList } = await import("../extension/lib/download-list.js?merge");
  await startDownloadList();
  await listeners.more();
  history.push(newer(1000));
  slow.hold();
  listeners.change(complete(1000));
  t.mock.timers.tick(40);
  await flush();
  history.splice(5, 1);
  listeners.erase(5);
  slow.release();
  fixture.requests.length = 0;
  t.mock.timers.tick(40);
  await flush();
  assert.deepEqual(fixture.requests.map(q => q.count), [1], "read only the new download");
  listeners.scroll();
  assert.equal(list.children[0].dataset.id, 1000);
  assert.ok(!list.children.some(row => row.dataset.id === 5));
});

test("typing in the search box abandons a slower read", async (t) => {
  const slow = holdable(fakeBrowser([item(1), item(2)]).downloads.search);
  const { list, listeners, search } = listPage(t, slow.search);
  const { startDownloadList } = await import("../extension/lib/download-list.js?abandon");
  await startDownloadList();
  slow.hold();
  listeners.change(complete(1));
  t.mock.timers.tick(40);
  await flush();
  search.value = "Report2";
  listeners.input();
  t.mock.timers.tick(120);
  await flush();
  assert.deepEqual(list.children.map(row => row.dataset.id), [2]);
  slow.release(); // The first read ends last, and must not bring its rows back.
  await flush();
  assert.deepEqual(list.children.map(row => row.dataset.id), [2]);
});

test("a live refresh keeps the result of an action, and a new search replaces it", async (t) => {
  const { listeners, message, search } = listPage(t, fakeBrowser([item(1)]).downloads.search);
  const { startDownloadList } = await import("../extension/lib/download-list.js?feedback");
  await startDownloadList();
  message.textContent = "Cannot safely quote this path.";
  listeners.change(complete(1));
  t.mock.timers.tick(300);
  await flush();
  assert.equal(message.textContent, "Cannot safely quote this path.");
  search.value = "Report1";
  listeners.input();
  t.mock.timers.tick(300);
  await flush();
  assert.equal(message.textContent, "");
});

test("choosing a path format saves it and uses it at once", async (t) => {
  const copied = recordCopies(t);
  const { listeners, format } = listPage(t, fakeBrowser([item(1)]).downloads.search, { isPopup: true });
  const saved = [];
  browser.storage.local.set = async (values) => { saved.push(values); };
  const { startDownloadList } = await import("../extension/lib/download-list.js?format");
  await startDownloadList({ maxRows: 5 });
  format.value = "posix";
  await listeners.format();
  listeners.keydown(press("1"));
  await flush();
  assert.deepEqual(saved, [{ pathFormat: "posix" }]);
  assert.deepEqual(copied, ["'/tmp/Report1.txt'"]);
});
