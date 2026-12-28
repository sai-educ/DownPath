import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as flush } from "node:timers/promises";

import { fakeBrowser } from "./download-fixture.mjs";
import { item, listPage, press, recordCopies } from "./list-page.mjs";

// Lets a test click a row and its checkbox, and see what they show.
function clickableRows(row) {
  const clone = row.content.cloneNode;
  row.content.cloneNode = () => {
    const node = clone();
    const li = node.firstElementChild;
    const parts = new Map();
    const create = li.querySelector;
    li.querySelector = (selector) => {
      if (!parts.has(selector)) {
        const part = create(selector);
        part.addEventListener = (name, fn) => { part[name] = fn; };
        parts.set(selector, part);
      }
      return parts.get(selector);
    };
    li.addEventListener = (name, fn) => { li[name] = fn; };
    li.classList = { toggle: (name, isOn) => { li[name] = isOn; }, remove() {} };
    return node;
  };
}
const clickWith = (target, keys) => target.click({ target, button: 0, preventDefault() {}, ...keys });
const selected = (list) => list.children.filter((row) => row["is-selected"]).map((row) => row.dataset.id);

const boxOf = (row) => row.querySelector(".choose");
const checked = (list) => list.children.filter((row) => boxOf(row).checked).map((row) => row.dataset.id);
// Like a browser, change the box first, then tell the box and its row.
async function check(row, keys = {}) {
  const box = boxOf(row);
  box.checked = !box.checked;
  const event = { target: box, button: 0, preventDefault() {}, ...keys };
  await box.click(event);
  await row.click(event);
}

test("Command-click and Shift-click select files, and their paths are copied together", async (t) => {
  const copied = recordCopies(t);
  const page = listPage(t, fakeBrowser([1, 2, 3, 4].map(item)).downloads.search);
  browser.storage.local.get = async () => ({ pathFormat: "posix" });
  browser.downloads.open = async () => assert.fail("a click with a modifier key opened the file");
  clickableRows(page.row);
  const { startDownloadList } = await import("../extension/lib/download-list.js?select");
  await startDownloadList();
  const [, second, third, fourth] = page.list.children;

  await clickWith(second, { metaKey: true });
  assert.equal(page.status.textContent, "Selected Report2.txt. 1 file selected.");
  await clickWith(fourth, { shiftKey: true });
  assert.equal(page.selection.hidden, false);
  assert.equal(page["selection-count"].textContent, "3 files selected");
  assert.deepEqual(selected(page.list), [2, 3, 4]);
  await page.listeners.copySelected();
  assert.deepEqual(copied, ["'/tmp/Report2.txt' '/tmp/Report3.txt' '/tmp/Report4.txt'"]);

  await clickWith(third, { ctrlKey: true });
  assert.deepEqual(selected(page.list), [2, 4]);
  page.listeners.keydown(press("c", { metaKey: true, target: {} }));
  await flush();
  assert.equal(copied[1], "'/tmp/Report2.txt' '/tmp/Report4.txt'");

  page.listeners.erase(2);
  assert.equal(page["selection-count"].textContent, "1 file selected");
  page.listeners.keydown(press("Escape", { target: {} }));
  assert.equal(page.selection.hidden, true);
  assert.deepEqual(selected(page.list), []);
  page.listeners.keydown(press("c", { metaKey: true, target: {} }));
  await flush();
  assert.equal(copied.length, 2, "nothing is selected, so the keys are left to the browser");
});

test("dragging one of the selected files takes every selected path", async (t) => {
  const page = listPage(t, fakeBrowser([1, 2, 3].map(item)).downloads.search);
  clickableRows(page.row);
  const { startDownloadList } = await import("../extension/lib/download-list.js?drag-selected");
  await startDownloadList();
  const [first, second, third] = page.list.children;
  await clickWith(first, { metaKey: true });
  await clickWith(third, { metaKey: true });
  const drag = (row) => {
    const data = {};
    row.dragstart({ preventDefault() {}, dataTransfer: { setData: (type, text) => { data[type] = text; } } });
    return data["text/plain"];
  };
  assert.equal(drag(third), "/tmp/Report1.txt\n/tmp/Report3.txt");
  assert.equal(drag(second), "/tmp/Report2.txt", "a file outside the selection goes alone");
});

test("checking boxes selects files without opening them, and one button copies their paths", async (t) => {
  const copied = recordCopies(t);
  const popup = listPage(t, fakeBrowser([1, 2, 3].map(item)).downloads.search, { isPopup: true });
  browser.downloads.open = async () => assert.fail("checking a box opened the file");
  clickableRows(popup.row);
  const { startDownloadList } = await import("../extension/lib/download-list.js?boxes");
  await startDownloadList({ maxRows: 5 });
  const [first, , third] = popup.list.children;

  await check(first);
  await check(third);
  assert.deepEqual(selected(popup.list), [1, 3]);
  assert.deepEqual(checked(popup.list), [1, 3]);
  assert.equal(popup.selection.hidden, false);
  assert.equal(popup["selection-count"].textContent, "2 files selected");
  await popup.listeners.copySelected();
  assert.deepEqual(copied, ["/tmp/Report1.txt\n/tmp/Report3.txt"]);

  await check(first);
  assert.deepEqual(checked(popup.list), [3], "checking a box again takes the file out");
  await check(third);
  assert.equal(popup.selection.hidden, true);
});

test("boxes follow every other way to select files", async (t) => {
  const page = listPage(t, fakeBrowser([1, 2, 3, 4].map(item)).downloads.search);
  clickableRows(page.row);
  const { startDownloadList } = await import("../extension/lib/download-list.js?boxes-follow");
  await startDownloadList();
  const [first, , third, fourth] = page.list.children;

  await clickWith(first, { metaKey: true });
  assert.deepEqual(checked(page.list), [1]);
  await check(fourth, { shiftKey: true });
  assert.deepEqual(checked(page.list), [1, 2, 3, 4], "Shift checks every box between the two");
  await check(third, { shiftKey: true });
  assert.deepEqual(checked(page.list), [1, 2, 3, 4], "a box inside the range stays checked");
  page.listeners.keydown(press("Escape", { target: {} }));
  assert.deepEqual(checked(page.list), []);
});

test("a row that is drawn again keeps its box checked", async (t) => {
  const history = [1, 2].map(item);
  const page = listPage(t, fakeBrowser(history).downloads.search);
  clickableRows(page.row);
  const { startDownloadList } = await import("../extension/lib/download-list.js?boxes-again");
  await startDownloadList();
  const [row] = page.list.children;
  await check(row);
  history[0].filename = "/tmp/Renamed.txt";
  page.listeners.change({ id: 1, filename: { current: "/tmp/Renamed.txt" } });
  t.mock.timers.tick(300);
  await flush();
  assert.ok(page.list.children[0] !== row, "the row was drawn again");
  assert.deepEqual(checked(page.list), [1]);
});
