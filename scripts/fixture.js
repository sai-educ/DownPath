// Loaded only in the temporary benchmark copy as downloads/downloads.js.
import { startDownloadList } from "../lib/download-list.js";
import { findOriginals, getLatestDownload, listDownloads, readDownloadPage } from "../lib/downloads.js";
import { createDuplicateIndex } from "../lib/duplicates.js";

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const file = (filename, contents, incognito = false, type = "text/plain") => browser.downloads.download({
  filename, incognito, url: URL.createObjectURL(new Blob([contents], { type })),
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
  if (find("header, #downloads #format, #copy-newest, #shortcut") || !find("#preferences #format") ||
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
  const pressKey = (node, key, shiftKey = false) => node.dispatchEvent(new win.KeyboardEvent("keydown", {
    key, shiftKey, bubbles: true, cancelable: true,
  }));
  // The settings panel saves the same format, and copying uses it at once.
  find("#settings").click();
  if (find("#format").value !== "posix") throw new Error("Settings show the wrong path format");
  find("#format").value = "url";
  find("#format").dispatchEvent(new win.Event("change", { bubbles: true }));
  await until(() => document.getElementById("format").value === "url", "path format saved in the popup");
  pressKey(win.document.body, "1");
  find("#done").click();
  pressKey(win.document.body, "1");
  await until(() => calls.length === 9, "number key");
  if (!calls.at(-1)[1].startsWith("file:///") || !row().querySelector(".copy").classList.contains("is-copied")) {
    throw new Error("Number key copied the wrong text");
  }
  const labels = () => [...find(".action-menu[open]").querySelectorAll("button:enabled")].map(b => b.textContent);
  choose("Copy As");
  if (labels()[0] !== "File Name") throw new Error("Missing copy choices");
  const choices = find(".action-menu[open]");
  if (choices.scrollHeight > choices.clientHeight) throw new Error("Copy choices clipped");
  pressKey(win.document.activeElement, "ArrowLeft");
  if (labels()[0] !== "Open" || win.document.activeElement.textContent !== "Copy As") {
    throw new Error("Left arrow did not return to Copy As");
  }
  pressKey(win.document.activeElement, "Tab");
  const name = record.filename.split(/[/\\]/).pop();
  for (const [label, expectedText] of [["File Name", name], ["Plain Path", record.filename], ["Markdown Link", "[" + name + "]("]]) {
    choose("Copy As");
    const count = calls.length;
    [...find(".action-menu[open]").querySelectorAll("button")].find(b => b.textContent === label).click();
    await until(() => calls.length > count, label);
    if (!calls.at(-1)[1].startsWith(expectedText)) throw new Error("Wrong text for " + label);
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
  const clickMenuItem = label =>
    [...find(".action-menu[open]").querySelectorAll("button")].find(b => b.textContent === label).click();
  if (find("#show-cleared").hidden) throw new Error("Missing way to show cleared downloads");
  find("#show-cleared").focus();
  find("#show-cleared").click();
  await until(() => find("#list li") && find("#show-cleared").hidden, "cleared downloads shown again");
  if (!win.document.activeElement.matches("#list li:first-child .copy")) throw new Error("Focus lost after showing downloads");
  rightClick(find("#list li"));
  clickMenuItem("Clear Preview Panel");
  await until(() => !find("#list li"), "preview cleared again");
  const fresh = await file("after-clear.txt", "fresh");
  await until(() => find('#list li[data-id="' + fresh + '"]'), "new download after clear");
  if (find("#list li + li")) throw new Error("Old preview returned");
  find("#settings").click();
  find("#layout").value = "compact";
  find("#layout").dispatchEvent(new win.Event("change", { bubbles: true }));
  find("#done").click();
  frame.height = 292;
  await until(() => win.document.documentElement.dataset.layout === "compact", "compact layout");
  const fileButton = find("#list .file");
  fileButton.focus();
  pressKey(fileButton, "F10", true);
  const menu = find(".action-menu[open]");
  if (menu.scrollHeight > menu.clientHeight || menu.getBoundingClientRect().bottom > win.innerHeight) {
    throw new Error("Compact menu clipped");
  }
  pressKey(win.document.activeElement, "ArrowUp");
  if (win.document.activeElement.textContent !== "Show Cleared Downloads") throw new Error("Menu navigation failed");
  pressKey(win.document.activeElement, "Tab");
  if (find("dialog[open]")) throw new Error("Menu stayed open");
  frame.remove();
}

// Change real shortcuts on the settings page, then restore the defaults.
async function checkShortcuts() {
  const frame = document.createElement("iframe");
  frame.src = browser.runtime.getURL("options/options.html");
  document.body.append(frame);
  const find = query => frame.contentDocument?.querySelector(query);
  const [open, copy] = ["_execute_action", "copy-latest-path"].map(name => `[data-command="${name}"] `);
  await until(() => find(open + "kbd")?.textContent && find(copy + "kbd").textContent, "current shortcuts");
  const defaults = [open, copy].map(section => find(section + "kbd").textContent);
  if (defaults.includes("Not set")) throw new Error("Missing default shortcut " + defaults);
  const record = section => {
    find(section + ".change").click();
    find(section + ".change").dispatchEvent(new frame.contentWindow.KeyboardEvent("keydown", {
      key: "F9", code: "F9", bubbles: true, cancelable: true,
    }));
  };
  record(open);
  await until(() => find(open + "kbd").textContent === "F9", "changed shortcut");
  record(copy);
  await until(() => find("#message").textContent.includes("already uses"), "shortcut conflict");
  if (find(copy + "kbd").textContent !== defaults[1]) throw new Error("Saved a conflicting shortcut");
  find(open + ".reset").click();
  await until(() => find(open + "kbd").textContent === defaults[0], "default shortcut");
  frame.remove();
}

// Save a custom format on the settings page, then use it in the full list.
async function checkFormats(list) {
  const frame = document.createElement("iframe");
  frame.src = browser.runtime.getURL("options/options.html");
  document.body.append(frame);
  const find = query => frame.contentDocument?.querySelector(query);
  const save = async (text, message) => {
    find("#templates").value = text;
    find("#save-templates").click();
    await until(() => find("#formats-message").textContent.includes(message), "message: " + message);
  };
  await until(() => find("#templates") && find("[data-command] kbd")?.textContent, "settings page");
  await save("open(file)", "{path}");
  await save("@{path}\nopen({quoted})", "Saved");
  const format = document.querySelector("#format");
  const values = () => [...format.options].map(option => option.textContent);
  await until(() => values().includes("open({quoted})"), "custom formats in the list");
  const target = list.querySelector("li");
  target.dispatchEvent(new MouseEvent("contextmenu", { button: 2, bubbles: true, cancelable: true }));
  const choose = label => [...document.querySelectorAll(".action-menu[open] button")].find(b => b.textContent === label);
  choose("Copy As").click();
  if (!choose("@{path}") || !choose("open({quoted})")) throw new Error("Missing custom formats in the menu");
  document.querySelector(".action-menu[open]").close();
  format.value = "template:@{path}";
  format.dispatchEvent(new Event("change"));
  await until(async () => (await browser.storage.local.get("pathFormat")).pathFormat === format.value, "custom format");
  await save("#{path}\nopen({quoted})", "Saved");
  await until(() => format.value === "template:#{path}", "edited custom format");
  await save("open({quoted})", "choose another");
  await until(() => format.value === "" && values().length === 7, "removed custom format");
  format.value = "plain";
  format.dispatchEvent(new Event("change"));
  frame.remove();

  const id = await file("invoice.pdf", "<title>Sign in</title>", false, "text/html");
  await until(() => list.querySelector('[data-id="' + id + '"]'), "web page row");
  const tags = [...list.querySelectorAll(".web-page:not([hidden])")].map(tag => tag.closest("li").dataset.id);
  if (tags.join() !== String(id)) throw new Error("Wrong web page warnings " + tags);
}

// The list must keep up while downloads finish faster than its refresh delay.
async function checkBatch(list) {
  await until(() => list.children.length > 1, "full list");
  let updates = 0;
  const observer = new MutationObserver(() => { updates++; });
  observer.observe(list, { childList: true });
  const batch = [];
  for (let i = 0; i < 60; i++) {
    batch.push(file("batch-" + i + ".txt", "batch " + i));
    await delay(25);
  }
  const ids = await Promise.all(batch);
  observer.disconnect();
  await until(() => ids.every(id => list.querySelector('[data-id="' + id + '"]')), "whole batch");
  return updates;
}

// The icons that a window's button showed, in order.
async function readIcons(windowId) {
  const values = await browser.storage.session.get();
  return Object.entries(values)
    .map(([key, path]) => [...key.split(":"), path])
    .filter(([type, , id]) => type === "icon" && Number(id) === windowId)
    .sort(([, a], [, b]) => a - b)
    .map(([, , , path]) => path);
}

// Watch slow downloads fill their rows, then finish or be canceled.
async function checkActive(list) {
  const slowFile = (filename, parts, options = "") =>
    browser.downloads.download({ filename, url: "SLOW_SERVER" + "?parts=" + parts + options });
  const frame = document.createElement("iframe");
  frame.width = 380;
  frame.height = 600;
  frame.src = browser.runtime.getURL("popup/popup.html");
  document.body.append(frame);
  const find = query => frame.contentDocument?.querySelector(query);
  await until(() => find("#list li"), "popup list");
  if (!find("#active").hidden) throw new Error("Active downloads shown too early");

  const sized = await slowFile("sized.zip", 45, "&sized");
  const unsized = await slowFile("unsized.zip", 200);
  const row = id => find('#active li[data-id="' + id + '"]');
  const level = id => Number(row(id).querySelector(".fill").getAttribute("aria-valuenow"));
  const pageRow = id => document.querySelector('#active li[data-id="' + id + '"]');
  await until(() => row(sized) && row(unsized) && pageRow(sized), "active rows");
  const levels = [];
  const speeds = [];
  while (level(sized) < 70) {
    levels.push(level(sized));
    speeds.push(row(sized).querySelector(".speed").textContent);
    await delay(200);
  }
  if (new Set(levels).size < 3 || levels.some((value, i) => value < levels[i - 1])) throw new Error("Row did not fill " + levels);
  if (!/^\d{3} KB\/s$/.test(speeds.at(-1))) throw new Error("Wrong speed " + speeds);
  const width = row(sized).querySelector(".fill").getBoundingClientRect().width / row(sized).getBoundingClientRect().width;
  if (width < 0.4 || width > 0.85) throw new Error("Wrong fill " + width);
  if (row(unsized).querySelector(".left").textContent !== "Size unknown" || row(unsized).querySelector(".fill").hasAttribute("aria-valuenow")) {
    throw new Error("Guessed an unknown size");
  }

  row(unsized).querySelector(".cancel").click();
  await until(() => !row(unsized) && !pageRow(unsized), "canceled download");
  if ((await browser.downloads.search({ id: unsized }))[0].state !== "interrupted") throw new Error("Cancel did nothing");
  if (find("#message").textContent) throw new Error("Unexpected message " + find("#message").textContent);

  // Newer files push this one off the popup's short list, but it must not vanish.
  for (let i = 0; i < 6; i++) await file("newer-" + i + ".txt", "newer");
  await until(() => row(sized)?.querySelector(".copy"), "finished row in the popup");
  await until(() => list.querySelector('[data-id="' + sized + '"] .copy') && !pageRow(sized), "finished row in the list");
  if (find('#list [data-id="' + sized + '"]') || find("#list").children.length !== 5) throw new Error("Wrong popup list");
  frame.remove();

  const windows = await browser.windows.getAll();
  const [ownIcons, privateIcons] = await Promise.all([false, true].map(async (isPrivate) => {
    const { id } = windows.find(({ incognito }) => incognito === isPrivate);
    if (!isPrivate) await until(async () => (await readIcons(id)).at(-1) === "normal", "normal icon");
    return (await readIcons(id)).filter(path => path !== "normal");
  }));
  if (new Set(ownIcons).size < 4 || ownIcons.some(path => !path.startsWith("data:image/svg"))) {
    throw new Error("Icon did not fill " + ownIcons.length);
  }
  if (privateIcons.length) throw new Error("Regular downloads shown on the private window's icon");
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
  const duplicates = createDuplicateIndex();
  const rows = await listDownloads(5, { duplicates });
  const popupMs = performance.now() - t;
  await findOriginals(rows, { duplicates });
  const popup = rows.map(duplicates.label);
  const popupLabelsMs = performance.now() - t;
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
  const matches = list.children.length;
  await checkPopup(live);
  await checkShortcuts();
  search.value = "";
  search.dispatchEvent(new Event("input"));
  await checkFormats(list);
  const batchUpdates = await checkBatch(list);
  await checkActive(list);
  return { regular, private: privateCount, pages, maxRendered, matches, batchUpdates,
    popup: popup.length, duplicate: popup[0].isDuplicate, popupMs, popupLabelsMs, listMs,
    shortcutPairMedianMs: timings.sort((a,b) => a-b)[3], searchWithDebounceMs };
}

run().catch(error => ({ error: String(error) + " " + error.stack }))
  .then(result => file("result.json", JSON.stringify(result)));
