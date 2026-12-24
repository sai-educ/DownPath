// Loaded only in the temporary benchmark copy as downloads/downloads.js.
import { startDownloadList } from "../lib/download-list.js";
import { listDownloads, readDownloadPage, getLatestDownload } from "../lib/downloads.js";

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const file = (filename, contents, incognito = false) => browser.downloads.download({
  filename, incognito, url: URL.createObjectURL(new Blob([contents], { type: "text/plain" })),
});

async function until(condition, label) {
  for (let i = 0; i < 400; i++) {
    if (await condition()) return;
    await delay(25);
  }
  throw new Error("Timed out waiting for " + label);
}

// Exercise the actual popup markup with temporary downloads. Intercept calls
// that would launch desktop applications or overwrite the system clipboard.
async function checkPopup(id) {
  const action = browser.runtime.getManifest().action;
  const icons = new Set([action.default_icon, ...action.theme_icons.flatMap(({ light, dark }) => [light, dark])]);
  for (const path of icons) {
    const image = new Image();
    image.src = browser.runtime.getURL(path);
    await image.decode();
    if (!image.naturalWidth) throw new Error("Missing toolbar icon " + path);
  }
  const frame = document.createElement("iframe");
  frame.style.border = "0";
  frame.width = 380;
  frame.height = 480;
  frame.src = browser.runtime.getURL(action.default_popup);
  document.body.append(frame);
  const selector = '#list li[data-id="' + id + '"]';
  const find = query => frame.contentDocument?.querySelector(query);
  await until(() => find(selector), "popup row");
  const win = frame.contentWindow;
  if (find("header, #format, #copy-newest, #shortcut") ||
      !find("footer #settings") || find("footer #help").href !== "https://github.com/sai-educ/DownPath/discussions/2" ||
      find("footer .source").textContent !== "Open source" ||
      find("footer .source").href !== "https://github.com/sai-educ/DownPath") {
    throw new Error("Unexpected popup controls or links");
  }
  find("#settings").click();
  if (find("#preferences").hidden || !find("#downloads").hidden) throw new Error("Missing settings panel");
  await until(() => find("#show-dates").checked, "initial date preference");
  find("#show-dates").click();
  await until(() => win.document.documentElement.dataset.showDates === "false", "live date change");
  find("#done").click();
  if (!find("#preferences").hidden || find("#downloads").hidden) throw new Error("Missing download list");
  find("#settings").click();
  if (find("#show-dates").checked) throw new Error("Date setting reset");
  find("#show-dates").click();
  find("#width").dispatchEvent(new win.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  if (!find("#preferences").hidden) throw new Error("Settings did not close on Escape");
  const calls = [];
  const api = win.browser.downloads;
  if (typeof api.open !== "function") throw new Error("Missing downloads.open permission");
  api.open = async value => calls.push(["open", value]);
  api.show = async value => calls.push(["show", value]);
  win.navigator.clipboard.writeText = async value => calls.push(["copy", value]);
  const [record] = await browser.downloads.search({ id });
  const row = () => find(selector);
  const rightClick = node => node.dispatchEvent(new win.MouseEvent("contextmenu", {
    button: 2, bubbles: true, cancelable: true, clientX: 310, clientY: 360,
  }));
  const choose = label => {
    if (rightClick(row().querySelector(".icon"))) throw new Error("Context menu not intercepted");
    const menu = find(".action-menu[open]");
    const rect = menu.getBoundingClientRect();
    if (rect.right > win.innerWidth || rect.bottom > win.innerHeight) throw new Error("Menu clipped");
    const button = [...menu.querySelectorAll("button")].find(b => b.textContent.startsWith(label));
    if (!button || button.disabled) throw new Error("Unavailable menu item " + label);
    button.click();
  };
  for (const node of [row(), row().querySelector(".name"), row().querySelector(".icon")]) node.click();
  const copy = row().querySelector(".copy");
  copy.click();
  if (!rightClick(copy) || find("dialog[open]")) throw new Error("Copy button context menu changed");
  choose("Open");
  choose("Show in");
  choose("Copy Download Link");
  await until(() => calls.length >= 7, "popup actions");
  const expected = [["open", id], ["open", id], ["open", id], ["copy", record.filename],
    ["open", id], ["show", id], ["copy", record.url]];
  if (JSON.stringify(calls) !== JSON.stringify(expected)) throw new Error("Wrong popup action");
  // The full list owns the format selector. The popup must still respect it.
  await browser.storage.local.set({ pathFormat: "posix" });
  await until(() => document.getElementById("format").value === "posix", "saved path format");
  copy.click();
  await until(() => calls.length === 8, "copy with saved format");
  if (calls.at(-1)[1] !== "'" + record.filename.replaceAll("'", "'\\''") + "'") {
    throw new Error("Popup ignored the saved path format");
  }
  choose("Always Open");
  find("dialog[open] button").click();
  choose("Delete File");
  find("dialog[open] button").click();
  if (!row() || row().classList.contains("is-missing")) throw new Error("Cancel deleted file");
  choose("Delete File");
  find("dialog[open] .delete-file").click();
  await until(() => row()?.classList.contains("is-missing"), "file marked missing");
  choose("Remove from History");
  await until(() => !row(), "history removal");
  const next = find("#list li");
  const remaining = (await browser.downloads.search({ state: "complete" })).length;
  rightClick(next);
  find(".action-menu[open] button:last-child").click();
  await until(() => !find("#list li") && !find("#see-more").hidden, "cleared preview");
  if ((await browser.downloads.search({ state: "complete" })).length !== remaining) {
    throw new Error("Preview cleared history");
  }
  const fresh = await file("after-clear.txt", "fresh");
  await until(() => find('#list li[data-id="' + fresh + '"]'), "new download after clear");
  if (find("#list li + li")) throw new Error("Old preview returned");
  find("#settings").click();
  find("#layout").value = "compact";
  find("#layout").dispatchEvent(new win.Event("change", { bubbles: true }));
  find("#done").click();
  frame.height = 236;
  await until(() => win.document.documentElement.dataset.layout === "compact", "compact layout");
  const key = (node, key, shiftKey = false) => node.dispatchEvent(new win.KeyboardEvent("keydown", {
    key, shiftKey, bubbles: true, cancelable: true,
  }));
  const fileButton = find("#list .file");
  fileButton.focus();
  key(fileButton, "F10", true);
  const menu = find(".action-menu[open]");
  if (menu.scrollHeight > menu.clientHeight || menu.getBoundingClientRect().bottom > win.innerHeight) {
    throw new Error("Compact menu clipped");
  }
  key(win.document.activeElement, "ArrowUp");
  if (win.document.activeElement.textContent !== "Clear Preview Panel") throw new Error("Menu navigation failed");
  key(win.document.activeElement, "Tab");
  if (find("dialog[open]")) throw new Error("Menu stayed open");
  frame.remove();
}

async function run() {
  await browser.windows.create({ incognito: true, url: "about:blank", focused: false });
  const original = await file("report.txt", "regular");
  for (let i = 1; i < 159; i += 8) {
    const group = [];
    for (let j = i; j < Math.min(i + 8, 159); j++) group.push(file("sample-" + j + ".txt", "regular"));
    await Promise.all(group);
  }
  await delay(30);
  const copy = await file("report(1).txt", "regular");
  await delay(30);
  for (let i = 0; i < 8; i++) await file("private-" + i + ".txt", "private", true);
  await until(async () => (await browser.downloads.search({ state: "complete" })).length >= 168, "downloads");
  const records = await browser.downloads.search({ state: "complete" });
  const regular = records.filter(r => !r.incognito).length;
  const privateCount = records.filter(r => r.incognito).length;
  const timings = [];
  for (let i = 0; i < 7; i++) {
    const start = performance.now();
    const latest = await getLatestDownload(false);
    if (latest?.name !== "report(1).txt") throw new Error("wrong regular shortcut");
    if (!(await getLatestDownload(true))?.name.startsWith("private-")) throw new Error("wrong private shortcut");
    timings.push(performance.now() - start);
  }
  const t = performance.now();
  const popup = await listDownloads(5);
  const popupMs = performance.now() - t;
  if (popup.some(row => row.name.startsWith("private-"))) throw new Error("private row in popup");
  const ids = new Set();
  let cursor = null;
  let pages = 0;
  do {
    const page = await readDownloadPage({ cursor });
    for (const row of page.entries) {
      if (row.isPrivate || ids.has(row.id)) throw new Error("incorrect page");
      ids.add(row.id);
    }
    cursor = page.next;
    if (++pages > 4) throw new Error("paging failed to terminate");
  } while (cursor);
  if (ids.size !== regular) throw new Error("missing page entries " + ids.size);
  const start = performance.now();
  await startDownloadList();
  const listMs = performance.now() - start;
  const list = document.querySelector("#list");
  let maxRendered = list.children.length;
  for (const index of [75, 150]) {
    document.querySelector("#load-more").click();
    await until(() => !!list.querySelector('[data-index="' + index + '"]'), "row " + index);
    maxRendered = Math.max(maxRendered, list.children.length);
  }
  await browser.downloads.erase({ id: original });
  const live = await file("live.txt", "regular");
  window.scrollTo(0, 0);
  await until(() => list.querySelector('[data-id="' + live + '"]') &&
    list.querySelector('[data-id="' + copy + '"] .duplicate')?.hidden, "live update after erasure");
  if (list.firstElementChild.getAttribute("aria-setsize") !== String(regular)) {
    throw new Error("live refresh lost loaded pages");
  }
  const search = document.querySelector("#search");
  search.value = "sample-1.txt";
  const searchStart = performance.now();
  search.dispatchEvent(new Event("input"));
  await until(() => list.children.length === 1 && list.querySelector(".name").textContent === search.value, "search");
  const searchWithDebounceMs = performance.now() - searchStart;
  await checkPopup(live);
  return { regular, private: privateCount, pages, maxRendered, matches: list.children.length,
    popup: popup.length, duplicate: popup[0].isDuplicate, popupMs, listMs,
    shortcutPairMedianMs: timings.sort((a,b) => a-b)[3], searchWithDebounceMs };
}

run().catch(error => ({ error: String(error) + " " + error.stack }))
  .then(result => file("result.json", JSON.stringify(result)));
