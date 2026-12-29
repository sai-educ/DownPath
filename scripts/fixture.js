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

// Checking boxes swaps the copy buttons for one that copies every path, and
// nothing in the popup moves.
async function checkBoxes(win, calls) {
  const find = query => win.document.querySelector(query);
  const rows = [...win.document.querySelectorAll("#list li")].slice(0, 3);
  const places = () => JSON.stringify([win.document.body, ...rows].map(node => {
    const { top, left, height } = node.getBoundingClientRect();
    return [top, left, height];
  }));
  const isVisible = node => node.checkVisibility({ visibilityProperty: true });
  await until(() => !find(".is-confirming"), "end of the last confirmation");
  const before = places();
  const boxes = rows.map(row => row.querySelector(".choose"));
  const count = calls.length;
  boxes[0].focus();
  boxes[0].click();
  boxes[2].click();
  if (places() !== before) throw new Error("Checking a box moved the popup " + before + " " + places());
  if (rows.some(row => isVisible(row.querySelector(".copy"))) || isVisible(find("#see-more")) ||
      !isVisible(find("#copy-selected")) || find("#copy-selected").textContent !== "Copy paths") {
    throw new Error("The copy buttons did not become one");
  }
  if (calls.length !== count) throw new Error("Checking a box opened a file");
  const records = await Promise.all([rows[0], rows[2]].map(row => browser.downloads.search({ id: Number(row.dataset.id) })));
  find("#preview-selected").click();
  const preview = find(".copy-preview[open]");
  const paths = records.map(([{ filename }]) => filename);
  if (!preview || preview.querySelector("textarea").value !== "Reference files:\n- " + paths.join("\n- ") ||
      calls.length !== count || rows.some(row => isVisible(row.querySelector(".copy-for")))) {
    throw new Error("Wrong selection preview");
  }
  const preset = preview.querySelector("select");
  preset.value = "json";
  preset.dispatchEvent(new win.Event("change"));
  preset.dispatchEvent(new win.KeyboardEvent("keydown", { key: "1", bubbles: true }));
  const shown = preview.querySelector("textarea").value;
  if (shown !== JSON.stringify(paths, null, 2) || calls.length !== count) throw new Error("Preview changed the clipboard");
  preview.querySelector(".preview-copy").click();
  await until(() => !preview.open, "copy preview closed");
  if (calls.pop()[1] !== shown || !boxes[0].checked || !boxes[2].checked) throw new Error("Preview copy mismatch");
  find("#copy-selected").click();
  await until(() => calls.length > count, "copied paths");
  const [, text] = calls.pop();
  if (text !== records.map(([{ filename }]) => filename).join("\n")) throw new Error("Wrong paths " + text);
  const press = key => win.document.activeElement.dispatchEvent(new win.KeyboardEvent("keydown", {
    key, bubbles: true, cancelable: true,
  }));
  press("ArrowDown");
  if (win.document.activeElement !== boxes[1]) throw new Error("Arrow key missed the next box");
  press("Escape");
  if (boxes.some(box => box.checked) || !isVisible(rows[0].querySelector(".copy")) || !isVisible(find("#see-more"))) {
    throw new Error("Escape did not clear the boxes");
  }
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
    if (rightClick(row().querySelector(".choose"))) throw new Error("Context menu not intercepted");
    const menu = find(".action-menu[open]");
    const rect = menu.getBoundingClientRect();
    if (rect.right > win.innerWidth || rect.bottom > win.innerHeight) throw new Error("Menu clipped");
    const button = [...menu.querySelectorAll("button")].find(b => b.textContent.startsWith(label));
    if (!button || button.disabled) throw new Error("Unavailable menu item " + label);
    button.click();
  };
  for (const node of [row(), row().querySelector(".name"), row().querySelector(".folder")]) node.click();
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
  await checkBoxes(win, calls);
  row().querySelector(".copy-for").click();
  const preview = find(".copy-preview[open]");
  if (!preview || preview.querySelector("textarea").value !== "Reference files:\n- " + record.filename ||
      preview.scrollWidth > preview.clientWidth || preview.scrollHeight > preview.clientHeight) {
    throw new Error("Single-file preview incorrect or clipped");
  }
  preview.querySelector(".preview-cancel").click();
  if (calls.length !== 7 || preview.open) throw new Error("Cancel opened or copied a file");
  choose("Copy for");
  find(".copy-preview[open] .preview-cancel").click();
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
  frame.height = 320;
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
  await until(() => format.value === "" && values().length === 10, "removed custom format");
  format.value = "plain";
  format.dispatchEvent(new Event("change"));
  frame.remove();

  const id = await file("invoice.pdf", "<title>Sign in</title>", false, "text/html");
  await until(() => list.querySelector('[data-id="' + id + '"]'), "web page row");
  const tags = [...list.querySelectorAll(".web-page:not([hidden])")].map(tag => tag.closest("li").dataset.id);
  if (tags.join() !== String(id)) throw new Error("Wrong web page warnings " + tags);
}

const finished = (id) => until(async () =>
  (await browser.downloads.search({ id }))[0]?.state === "complete", "download " + id);

// Filters, selecting several files, formats for file types, earlier sessions,
// copying when a download finishes, and cleaning up.
async function checkTools(list) {
  const copies = [];
  navigator.clipboard.writeText = async (text) => { copies.push(text); };
  browser.downloads.open = async () => { throw new Error("Opened a file"); };
  const $ = (query) => document.querySelector(query);
  const search = $("#search");
  const message = $("#message");
  const find = (text) => {
    search.value = text;
    search.dispatchEvent(new Event("input"));
  };
  const rowOf = (id) => list.querySelector('[data-id="' + id + '"]');

  const zip = await file("filters.zip", "zip");
  await until(() => rowOf(zip), "zip row");
  find("type:archive after:today");
  await until(() => list.children.length === 1 && rowOf(zip), "type and date filters");
  find("after:banana");
  await until(() => message.textContent.includes("after:banana"), "filter problem");
  find("");
  await until(() => list.children.length > 1 && !message.textContent, "cleared search");

  const chosen = [...list.children].slice(0, 2);
  const paths = await Promise.all(chosen.map(async (row) =>
    (await browser.downloads.search({ id: Number(row.dataset.id) }))[0].filename));
  for (const row of chosen) row.dispatchEvent(new MouseEvent("click", { bubbles: true, metaKey: true }));
  if ($("#selection").hidden || $("#selection-count").textContent !== "2 files selected" ||
      !chosen.every((row) => row.classList.contains("is-selected"))) {
    throw new Error("Files were not selected");
  }
  $("#copy-selected").click();
  await until(() => copies.length === 1, "copied selection");
  if (copies[0] !== paths.join("\n")) throw new Error("Wrong selection text " + copies[0]);
  $("#preview-selected").click();
  const preview = $(".copy-preview[open]");
  const preset = preview.querySelector("select");
  preset.value = "python";
  preset.dispatchEvent(new Event("change"));
  const write = navigator.clipboard.writeText;
  navigator.clipboard.writeText = async () => { throw new Error("Clipboard blocked"); };
  preview.querySelector(".preview-copy").click();
  await until(() => preview.querySelector('[role="alert"]').textContent, "clipboard problem");
  navigator.clipboard.writeText = write;
  preset.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true }));
  await until(() => !preview.open, "retried preview copy");
  if (copies[1] !== "paths = " + JSON.stringify(paths, null, 2) || $("#format").value !== "plain") {
    throw new Error("Wrong Python text or saved format changed");
  }
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  if (!$("#selection").hidden || list.querySelector(".is-selected")) throw new Error("Selection not cleared");

  await browser.storage.local.set({ typeFormats: [{ types: ["archive"], format: "template:<{name}|{stem}|{ext}|{size}>" }] });
  await until(async () => {
    rowOf(zip).querySelector(".copy").click();
    await delay(30);
    return copies.at(-1) === "<filters.zip|filters|zip|3 B>";
  }, "format for a file type");
  await browser.storage.local.remove("typeFormats");

  await browser.storage.local.set({ rememberPaths: true });
  await until(async () => (await browser.storage.local.get("remembered")).remembered?.length > 0, "remembered paths");
  const { remembered } = await browser.storage.local.get("remembered");
  if (remembered.some(({ path }) => path.includes("private-"))) throw new Error("Remembered a private download");
  const earlier = {
    session: "an-earlier-session", id: 1, path: "/tmp/earlier file.pdf",
    startTime: new Date(Date.now() - 86400000).toISOString(), website: "papers.example",
  };
  // The list holds 100 paths at most, so the oldest one makes room.
  const others = remembered.slice(0, 99);
  await browser.storage.local.set({ remembered: [earlier, ...others] });
  find("earlier file");
  const earlierRow = () => $("#earlier li");
  await until(() => earlierRow() && !$("#earlier-title").hidden && !list.children.length, "earlier session row");
  earlierRow().querySelector(".copy").click();
  await until(() => copies.at(-1) === earlier.path, "copied earlier path");
  earlierRow().click();
  if (!message.textContent.includes("earlier browser session")) throw new Error("Tried to open an earlier file");
  earlierRow().dispatchEvent(new MouseEvent("contextmenu", { button: 2, bubbles: true, cancelable: true }));
  const menu = [...document.querySelectorAll(".action-menu[open] button")];
  if (menu.map((button) => button.textContent).join() !== "Copy As,Copy for…,Forget This Path") throw new Error("Wrong menu for an earlier file");
  menu[1].click();
  const earlierPreview = $(".copy-preview[open]");
  const output = earlierPreview.querySelector("textarea");
  if (output.value.includes(earlier.website)) throw new Error("Website included without asking");
  earlierPreview.querySelector("input").click();
  if (!output.value.endsWith(earlier.path + " (papers.example)")) throw new Error("Missing source website");
  earlierPreview.querySelector(".preview-cancel").click();
  earlierRow().dispatchEvent(new MouseEvent("contextmenu", { button: 2, bubbles: true, cancelable: true }));
  $(".action-menu[open] button:last-child").click();
  await until(() => !earlierRow(), "forgotten path");
  const kept = (await browser.storage.local.get("remembered")).remembered;
  if (kept.length !== others.length || kept.some(({ session }) => session === earlier.session)) {
    throw new Error("Forgot the wrong path");
  }
  find("");
  await browser.storage.local.set({ rememberPaths: false });

  await browser.storage.local.set({ autoCopy: true });
  const auto = await file("auto-copied.txt", "auto");
  const [{ filename }] = await browser.downloads.search({ id: auto });
  await until(async () => (await browser.storage.session.get("test-copied"))["test-copied"] === filename,
    "path copied when the download finished");
  await browser.storage.local.set({ autoCopy: false });

  const first = await file("tidy.txt", "same size");
  await finished(first);
  const copy = await file("tidy(1).txt", "same size");
  await finished(copy);
  $("#clean-up").click();
  await until(() => !$("#cleanup-choices").hidden, "cleanup choices");
  if ($("#delete-copies").hidden) throw new Error("Found no duplicate copy: " + $("#copies-count").textContent);
  $("#delete-copies").click();
  const listed = [...document.querySelectorAll("#copies-list li")].map((item) => item.textContent);
  if (listed.length !== 1 || !listed[0].endsWith("tidy(1).txt")) throw new Error("Wrong copies to delete: " + listed);
  $("#confirm-delete").click();
  await until(() => $("#cleanup-status").textContent.startsWith("Deleted 1 file"), "deleted copy");
  await until(() => !$("#cleanup-choices").hidden && !$("#remove-missing").hidden, "missing file found");
  $("#remove-missing").click();
  await until(() => $("#cleanup-status").textContent.startsWith("Removed"), "removed missing files");
  if ((await browser.downloads.search({ id: copy })).length) throw new Error("The deleted copy is still listed");
  if (!(await browser.downloads.search({ id: first }))[0]?.exists) throw new Error("Clean up touched the first download");
  $("#close-cleanup").click();
  if ($("#cleanup").open) throw new Error("Clean up stayed open");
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
  const resumable = await slowFile("resumable.zip", 70, "&sized&resumable");
  const row = id => find('#active li[data-id="' + id + '"]');
  const status = id => row(id)?.dataset.status;
  const read = async id => (await browser.downloads.search({ id }))[0];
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

  // Pause and resume, where the website can continue a download.
  await until(() => row(resumable), "resumable row");
  row(resumable).querySelector(".pause").click();
  await until(() => status(resumable) === "paused" && pageRow(resumable)?.dataset.status === "paused", "paused download");
  const held = await read(resumable);
  if (!held.paused || row(resumable).querySelector(".left").textContent !== "Paused" ||
      row(resumable).querySelector(".pause").textContent !== "Resume") {
    throw new Error("Pause did not hold the download");
  }
  await delay(600);
  if ((await read(resumable)).bytesReceived !== held.bytesReceived) throw new Error("A paused download kept arriving");
  row(resumable).querySelector(".pause").click();
  await until(async () => status(resumable) === "running" && (await read(resumable)).bytesReceived > held.bytesReceived,
    "resumed download");
  if (row(resumable).querySelector(".pause").textContent !== "Pause") throw new Error("Resume left the wrong button");

  // A canceled download stays, to try it again or to remove it.
  row(unsized).querySelector(".cancel").click();
  await until(() => status(unsized) === "stopped" && pageRow(unsized)?.dataset.status === "stopped", "canceled download");
  const stopped = await read(unsized);
  if (stopped.state !== "interrupted") throw new Error("Cancel did nothing");
  if (row(unsized).querySelector(".left").textContent !== "Canceled" || row(unsized).querySelector(".pause").textContent !== "Retry") {
    throw new Error("A canceled download cannot be tried again");
  }
  if (find("#message").textContent) throw new Error("Unexpected message " + find("#message").textContent);
  row(unsized).querySelector(".pause").click();
  let again;
  await until(async () => {
    const running = await browser.downloads.search({ state: "in_progress" });
    again = running.find(({ id, url }) => id !== unsized && url === stopped.url)?.id;
    return again !== undefined && !row(unsized) && row(again);
  }, "download started again");
  if (await read(unsized)) throw new Error("Retry left two records of one file");
  // This website cannot continue a download, so pausing it stops it.
  row(again).querySelector(".pause").click();
  await until(() => status(again) === "stopped" && find("#message").textContent.includes("cannot continue"), "pause that stops");
  row(again).querySelector(".cancel").click();
  await until(async () => !row(again) && !pageRow(again) && !(await read(again)), "removed download");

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
  await checkTools(list);
  await checkActive(list);
  return { regular, private: privateCount, pages, maxRendered, matches, batchUpdates,
    popup: popup.length, duplicate: popup[0].isDuplicate, popupMs, popupLabelsMs, listMs,
    shortcutPairMedianMs: timings.sort((a,b) => a-b)[3], searchWithDebounceMs };
}

run().catch(error => ({ error: String(error) + " " + error.stack }))
  .then(result => file("result.json", JSON.stringify(result)));
