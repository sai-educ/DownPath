import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as flush } from "node:timers/promises";

const MB = 1024 * 1024;

const ROW_HEIGHT = 50;

// Like a browser's, this collection has no array methods.
const collection = (items) => ({ ...items, length: items.length, [Symbol.iterator]: () => items.values() });

// Just enough of an element for the active list.
function element({ parts = [], ...values } = {}) {
  const found = new Map(parts.map((selector) => [selector, element()]));
  return {
    dataset: {}, style: { values: {}, setProperty(name, value) { this.values[name] = value; } }, attributes: {}, children: collection([]), textContent: "",
    get offsetTop() { return [...(this.parentElement?.children ?? [])].indexOf(this) * ROW_HEIGHT; },
    querySelector: (selector) => found.get(selector),
    setAttribute(name, value) { this.attributes[name] = value; },
    removeAttribute(name) { delete this.attributes[name]; },
    addEventListener(name, fn) { this[name] = fn; },
    append() {}, prepend() {},
    replaceChildren(...rows) {
      for (const row of this.children) row.parentElement = null;
      for (const row of rows) row.parentElement = this;
      this.children = collection(rows);
    },
    ...values,
  };
}

const active = (id, received, total = 100 * MB, values = {}) => ({
  id, bytesReceived: received, totalBytes: total, incognito: false, state: "in_progress", exists: false, filename: `/tmp/file${id}.zip`,
  startTime: new Date(1700000000000 + id).toISOString(), url: "https://a.example/", ...values,
});
const done = (item) => ({ ...item, state: "complete", exists: true });

async function openList(t, items, { search = null } = {}) {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1800000000000 });
  const page = { items, listeners: {}, canceled: [], paused: [], resumed: [], erased: [], started: [], session: {}, listed: new Set(), changes: 0, searches: 0 };
  const change = (id, values) => { page.items = page.items.map((item) => (item.id === id ? { ...item, ...values } : item)); };
  const event = (name) => ({ addListener: (fn) => { page.listeners[name] = fn; } });
  const elements = { active: element({ hidden: true }), message: element(), status: element(), search };
  elements["active-row"] = { content: { cloneNode: () => {
    const row = element({ parts: [".fill", ".name", ".amount", ".speed", ".left", ".pause", ".cancel"] });
    const part = row.querySelector;
    row.querySelector = (selector) => part(selector.startsWith("button") ? ".pause" : selector);
    return { firstElementChild: row };
  } } };
  globalThis.document = {
    hidden: false, activeElement: null, createElement: () => element(),
    getElementById: (id) => elements[id],
    addEventListener: (name, fn) => { page.listeners[name] = fn; },
  };
  globalThis.ResizeObserver = class {
    constructor(callback) { page.resizeMessage = callback; }
    observe(target) { assert.equal(target, elements.message); }
  };
  globalThis.browser = {
    extension: { inIncognitoContext: false },
    downloads: {
      search: async ({ state, id }) => {
        if (state === "in_progress") page.searches++;
        return page.items.filter((item) => (state === undefined || item.state === state) && (id === undefined || item.id === id));
      },
      cancel: async (id) => {
        if (page.cannotCancel) throw new Error("unavailable");
        page.canceled.push(id);
      },
      // Like Firefox, a paused download is interrupted, and can continue.
      pause: async (id) => {
        page.paused.push(id);
        change(id, { state: "interrupted", paused: !page.cannotContinue, canResume: !page.cannotContinue });
      },
      resume: async (id) => {
        page.resumed.push(id);
        change(id, { state: "in_progress", paused: false, canResume: false });
      },
      erase: async ({ id }) => {
        page.erased.push(id);
        page.items = page.items.filter((item) => item.id !== id);
      },
      download: async (options) => { page.started.push(options); },
      onCreated: event("created"), onChanged: event("changed"), onErased: event("erased"),
    },
    storage: { session: { get: async () => page.session, onChanged: event("session") } },
  };
  t.after(() => { delete globalThis.browser; delete globalThis.document; delete globalThis.ResizeObserver; });
  const { createActiveList } = await import("../extension/lib/active-list.js?" + encodeURIComponent(t.name));
  page.list = createActiveList({
    readEntry: async (id) => ({ id, name: `file${id}.zip`, isMissing: Boolean(page.missing) }),
    createRow: (entry) => {
      const row = element({ parts: ["button"], entry });
      row.dataset.id = entry.id;
      return row;
    },
    isListed: (id) => page.listed.has(id),
    onChange: () => { page.changes++; },
  });
  await page.list.start();
  Object.assign(page, elements, {
    rows: () => [...elements.active.children],
    wait: async (ms = 500) => { t.mock.timers.tick(ms); await flush(); },
    end: async (id, values) => {
      page.items = page.items.map((item) => (item.id === id ? { ...done(item), ...values } : item));
      page.listeners.changed({ id, state: { current: values?.state ?? "complete" } });
      await flush();
    },
    // The list below takes over a finished file, so its row here goes away.
    finish: async (id) => {
      page.listed.add(id);
      await page.end(id);
    },
    // From the keyboard, so that a row that just moved does not ignore it.
    click: async (row, selector) => {
      await row.querySelector(selector).click(KEYBOARD);
      await flush();
    },
  });
  return page;
}

const MOUSE = { detail: 1 };
const KEYBOARD = { detail: 0 };

const text = (row) => [".amount", ".speed", ".left"].map((part) => row.querySelector(part).textContent);
const level = (row) => row.querySelector(".fill").style.values["--level"];

test("a row fills and shows its speed while the file downloads", async (t) => {
  const page = await openList(t, [active(1, 0)]);
  const [row] = page.rows();
  assert.equal(page.active.hidden, false);
  assert.equal(row.querySelector(".name").textContent, "file1.zip");
  assert.deepEqual(text(row), ["0 B of 100 MB", "", ""]);
  for (let i = 1; i <= 4; i++) {
    page.items = [active(1, i * 5 * MB)];
    await page.wait();
  }
  assert.equal(page.rows()[0], row, "the same row is kept, so that it can animate");
  assert.deepEqual(text(row), ["20 of 100 MB", "10 MB/s", "8 s left"]);
  assert.equal(level(row), 0.2);
  assert.equal(row.querySelector(".fill").attributes["aria-valuenow"], "20");
});

test("the first look uses the browser's own estimate of the speed", async (t) => {
  const page = await openList(t, [active(1, 50 * MB, 100 * MB, { estimatedEndTime: new Date(1800000010000).toISOString() })]);
  assert.deepEqual(text(page.rows()[0]), ["50 of 100 MB", "5 MB/s", "10 s left"]);
});

test("a file of unknown size shows its speed without filling", async (t) => {
  const page = await openList(t, [active(1, 3 * MB, -1)]);
  const [row] = page.rows();
  assert.deepEqual(text(row), ["3 MB", "", "Size unknown"]);
  assert.equal(level(row), 0);
  assert.ok(!("aria-valuenow" in row.querySelector(".fill").attributes));
});

test("only this window's kind of downloads appear, and the oldest keeps its place at the top", async (t) => {
  const page = await openList(t, [active(1, 0), active(3, 0), active(2, 0, 100, { incognito: true })]);
  assert.deepEqual(page.rows().map((row) => row.dataset.id), [1, 3]);
});

test("nothing runs when nothing is downloading, or when the page is hidden", async (t) => {
  const page = await openList(t, []);
  assert.equal(page.active.hidden, true);
  await page.wait(60000);
  assert.equal(page.searches, 1);
  page.items = [active(1, 0)];
  page.listeners.created(page.items[0]);
  await page.wait();
  assert.equal(page.rows().length, 1);
  document.hidden = true;
  await page.wait();
  const { searches } = page;
  await page.wait(60000);
  assert.equal(page.searches, searches);
  document.hidden = false;
  page.listeners.visibilitychange();
  await flush();
  assert.equal(page.searches, searches + 1);
});

test("a finished file turns into a normal row until the list below shows it", async (t) => {
  const page = await openList(t, [active(1, 99 * MB)]);
  await page.end(1);
  assert.equal(page.rows()[0].entry.id, 1);
  assert.equal(page.list.hasRows(), true);
  await page.wait(60000);
  assert.equal(page.rows().length, 1, "an older file that is not in the list below stays");
  page.list.drop([{ id: 1 }]);
  assert.equal(page.rows().length, 0);
  assert.equal(page.active.hidden, true);
  assert.equal(page.list.hasRows(), false);
});

test("a file that the list already shows does not appear twice", async (t) => {
  const page = await openList(t, [active(1, 99 * MB)]);
  page.listed.add(1);
  await page.end(1);
  assert.equal(page.rows().length, 0);
});

test("clearing the preview removes finished files but not active ones", async (t) => {
  const page = await openList(t, [active(1, 0), active(2, 0)]);
  await page.end(1);
  page.list.clearFinished();
  assert.deepEqual(page.rows().map((row) => row.dataset.id), [2]);
});

test("a stopped download stays to be tried again, and only a failure is explained", async (t) => {
  const page = await openList(t, [active(1, 50 * MB), active(2, 50 * MB), active(3, 0)]);
  await page.end(1, { state: "interrupted", error: "USER_CANCELED" });
  assert.deepEqual([page.rows().length, page.message.textContent], [3, ""]);
  assert.deepEqual(text(page.rows()[0]), ["", "", "Canceled"]);
  assert.equal(level(page.rows()[0]), 0);
  await page.end(2, { state: "interrupted", error: "NETWORK_FAILED" });
  assert.deepEqual(text(page.rows()[1]), ["", "", "Did not finish"]);
  assert.match(page.message.textContent, /could not finish downloading file2\.zip/i);
  page.listeners.erased(3);
  assert.deepEqual(page.rows().map((row) => row.dataset.id), [1, 2]);
});

test("several failures share a message, which goes away when they are tried again", async (t) => {
  const page = await openList(t, [active(1, 0), active(2, 0)]);
  const failed = { state: "interrupted", error: "NETWORK_FAILED" };
  await Promise.all([1, 2].map((id) => page.end(id, failed)));
  assert.match(page.message.textContent, /could not finish downloading 2 files/i);
  page.items = [active(1, 0), { ...active(2, 0), ...failed }];
  page.listeners.changed({ id: 1, state: { current: "in_progress" } });
  await page.wait();
  assert.match(page.message.textContent, /could not finish downloading file2\.zip/i);
  page.items = [active(1, 0), active(2, 0)];
  await page.wait();
  assert.equal(page.message.textContent, "");
});

test("a finished file that is deleted is marked as missing", async (t) => {
  const page = await openList(t, [active(1, 0)]);
  await page.end(1);
  assert.equal(page.rows()[0].entry.isMissing, false);
  page.missing = true;
  await page.list.updateFinished(1);
  assert.equal(page.rows()[0].entry.isMissing, true);
  page.missing = false;
  page.listeners.changed({ id: 1, exists: { current: true } });
  await flush();
  assert.equal(page.rows()[0].entry.isMissing, false);
});

test("a slow check cannot bring back a download that ended meanwhile", async (t) => {
  const page = await openList(t, [active(1, 0)]);
  const { search } = browser.downloads;
  const slow = Promise.withResolvers();
  const before = page.items;
  browser.downloads.search = async (query) => {
    browser.downloads.search = search;
    await slow.promise;
    return before.filter((item) => item.state === query.state);
  };
  await page.wait();
  await page.finish(1);
  await page.listeners.visibilitychange();
  slow.resolve();
  await flush();
  assert.equal(page.rows().length, 0);
});

test("Cancel stops the download, and explains a failure", async (t) => {
  const page = await openList(t, [active(1, 0)]);
  await page.wait();
  const cancel = page.rows()[0].querySelector(".cancel");
  assert.equal(cancel.attributes["aria-label"], "Cancel the download of file1.zip");
  page.cannotCancel = true;
  await cancel.click(MOUSE);
  assert.match(page.message.textContent, /could not cancel/i);
  page.cannotCancel = false;
  await cancel.click(MOUSE);
  assert.deepEqual(page.canceled, [1]);
});

test("each Cancel button stops its own download", async (t) => {
  const page = await openList(t, [active(1, 0), active(2, 0), active(3, 0)]);
  await page.wait();
  for (const row of page.rows().toReversed()) await row.querySelector(".cancel").click(MOUSE);
  assert.deepEqual(page.canceled, [3, 2, 1]);
});

test("Cancel ignores a click just after its row moved, but not one in a row that stayed", async (t) => {
  const page = await openList(t, [active(1, 0), active(2, 0), active(3, 0)]);
  await page.wait();
  await page.finish(2);
  const [stayed, moved] = page.rows().map((row) => row.querySelector(".cancel"));
  await moved.click(MOUSE);
  assert.deepEqual(page.canceled, []);
  await stayed.click(MOUSE);
  assert.deepEqual(page.canceled, [1]);
  await moved.click(KEYBOARD);
  assert.deepEqual(page.canceled, [1, 3], "the focus stays on the row, so the keyboard is always right");
  await page.wait();
  await moved.click(MOUSE);
  assert.deepEqual(page.canceled, [1, 3, 3]);
});

test("Cancel ignores a click just after a message moved the rows", async (t) => {
  const page = await openList(t, [active(1, 0)]);
  await page.wait();
  const cancel = page.rows()[0].querySelector(".cancel");
  page.resizeMessage();
  await cancel.click(MOUSE);
  assert.deepEqual(page.canceled, []);
  await page.wait();
  await cancel.click(MOUSE);
  assert.deepEqual(page.canceled, [1]);
});

test("small files that come and go do not block canceling a large one", async (t) => {
  const page = await openList(t, [active(1, 0)]);
  await page.wait();
  for (let id = 2; id < 6; id++) {
    page.items = [...page.items, active(id, 0)];
    page.listeners.created({ id });
    await page.wait();
    await page.end(id);
    page.list.drop([{ id }]);
    await page.rows()[0].querySelector(".cancel").click(MOUSE);
  }
  assert.deepEqual(page.canceled, [1, 1, 1, 1]);
});

test("the focus stays with the same download, and never moves to another Cancel button", async (t) => {
  const page = await openList(t, [active(1, 0), active(2, 0), active(3, 0)]);
  const focused = [];
  const rows = page.rows();
  for (const row of rows) {
    Object.assign(row.querySelector("button"), { closest: () => row, focus: () => focused.push(row.dataset.id) });
  }
  document.activeElement = rows[1].querySelector("button");
  await page.finish(1);
  assert.deepEqual(focused, [2]);
  await page.finish(2);
  assert.deepEqual(focused, [2]);
});

test("searching filters the active downloads by name", async (t) => {
  const search = element({ value: "" });
  const page = await openList(t, [active(1, 0), active(2, 0)], { search });
  search.value = "FILE2";
  search.input();
  assert.deepEqual(page.rows().map((row) => row.dataset.id), [2]);
  const { changes } = page;
  search.value = "other";
  search.input();
  assert.equal(page.list.hasRows(), false, "only visible rows count");
  assert.equal(page.changes, changes + 1);
});

const label = (row, selector) => row.querySelector(selector).textContent;
const pausedChange = (id) => ({ id, state: { current: "interrupted" }, paused: { current: true }, canResume: { current: true } });

test("Pause holds a download in its row, and Resume continues it", async (t) => {
  const page = await openList(t, [active(1, 20 * MB)]);
  const [row] = page.rows();
  assert.deepEqual([label(row, ".pause"), label(row, ".cancel")], ["Pause", "Cancel"]);
  assert.equal(row.querySelector(".pause").attributes["aria-label"], "Pause the download of file1.zip");

  await page.click(row, ".pause");
  await page.listeners.changed(pausedChange(1));
  assert.deepEqual(page.paused, [1]);
  assert.equal(page.status.textContent, "Paused the download of file1.zip");
  assert.equal(page.rows()[0], row, "the same row stays in place");
  assert.deepEqual(text(row), ["20 of 100 MB", "", "Paused"]);
  assert.equal(level(row), 0.2);
  assert.deepEqual([label(row, ".pause"), label(row, ".cancel")], ["Resume", "Cancel"]);
  assert.equal(page.message.textContent, "");

  const { searches } = page;
  await page.wait(60000);
  assert.equal(page.searches, searches, "a paused download needs no watching");

  await page.click(row, ".pause");
  await page.listeners.changed({ id: 1, state: { current: "in_progress" }, paused: { current: false } });
  assert.deepEqual(page.resumed, [1]);
  assert.deepEqual([label(row, ".pause"), text(row)[2]], ["Pause", ""]);
  page.items = [active(1, 30 * MB)];
  await page.wait();
  assert.equal(level(row), 0.3, "it is watched again");
});

test("a paused download is there when the list opens", async (t) => {
  const page = await openList(t, [{ ...active(1, 3 * MB, -1), state: "interrupted", paused: true, canResume: true }]);
  assert.deepEqual(text(page.rows()[0]), ["3 MB", "", "Paused"]);
  assert.equal(label(page.rows()[0], ".pause"), "Resume");
});

test("pausing where the website cannot continue stops the download, and says so", async (t) => {
  const page = await openList(t, [active(1, 20 * MB)]);
  page.cannotContinue = true;
  const [row] = page.rows();
  await page.click(row, ".pause");
  await page.listeners.changed({ id: 1, state: { current: "interrupted" } });
  assert.match(page.message.textContent, /file1\.zip stopped, because this website cannot continue a download/);
  assert.deepEqual([label(row, ".pause"), label(row, ".cancel"), text(row)[2]], ["Retry", "Remove", "Canceled"]);
});

test("canceling a paused download leaves it to be tried again", async (t) => {
  const page = await openList(t, [{ ...active(1, 3 * MB), state: "interrupted", paused: true, canResume: true }]);
  const [row] = page.rows();
  await page.click(row, ".cancel");
  assert.deepEqual(page.canceled, [1]);
  page.items = [{ ...active(1, 0), state: "interrupted", paused: false, canResume: false, error: "USER_CANCELED" }];
  await page.listeners.changed({ id: 1, paused: { current: false }, canResume: { current: false } });
  assert.deepEqual([label(row, ".pause"), text(row)[2]], ["Retry", "Canceled"]);
});

test("Retry continues a download that can, and otherwise starts it again from its address", async (t) => {
  const stopped = { state: "interrupted", error: "NETWORK_FAILED" };
  const page = await openList(t, [{ ...active(1, 5 * MB), ...stopped, canResume: true }, { ...active(2, 0), ...stopped }]);
  assert.equal(page.rows().length, 0, "old stops are not listed");
  page.session = { stops: [[1, Date.now() - 60_000], [2, Date.now() - 60_000]] };
  await page.listeners.session({ stops: {} });
  const [first, second] = page.rows();
  assert.deepEqual(text(first), ["", "", "Did not finish"]);

  await page.click(first, ".pause");
  assert.deepEqual([page.resumed, page.started], [[1], []]);
  await page.click(second, ".pause");
  assert.deepEqual(page.started, [{ url: "https://a.example/", incognito: false }]);
  assert.deepEqual(page.erased, [2], "one record of the file is left");
  assert.equal(page.status.textContent, "Started downloading file2.zip again");
});

test("a stop from more than half an hour ago is not listed", async (t) => {
  const page = await openList(t, []);
  page.items = [{ ...active(1, 0), state: "interrupted", error: "USER_CANCELED" }];
  page.session = { stops: [[1, Date.now() - 31 * 60_000]] };
  await page.listeners.session({ stops: {} });
  assert.equal(page.rows().length, 0);
});

test("a download from a page's own data cannot be tried again, only removed", async (t) => {
  const page = await openList(t, [active(1, 0, 100, { url: "blob:https://a.example/1" })]);
  await page.end(1, { state: "interrupted", error: "USER_CANCELED" });
  const [row] = page.rows();
  assert.equal(row.querySelector(".pause").hidden, true);
  await page.click(row, ".cancel");
  assert.deepEqual(page.erased, [1]);
  assert.equal(page.status.textContent, "Removed file1.zip from the list");
  page.listeners.erased(1);
  assert.equal(page.rows().length, 0);
});

test("an action that fails is explained", async (t) => {
  const page = await openList(t, [active(1, 0)]);
  browser.downloads.pause = async () => { throw new Error("unavailable"); };
  await page.click(page.rows()[0], ".pause");
  assert.equal(page.message.textContent, "Could not pause the download of file1.zip. Try again.");
});
