// The list of downloads, shared by the popup and the downloads page.
import { formatDate, formatShortDate } from "./dates.js";
import { UNSAFE_PATH, openFile, showActions } from "./download-actions.js";
import { PAGE_SIZE, listDownloads, readDownloadPage, updateDownloads } from "./downloads.js";
import { createFileIcon } from "./file-icon.js";
import { formatPath, hasHiddenControls } from "./paths.js";
import { loadPathFormat, loadView, savePathFormat } from "./settings.js";
import { areWebsiteIconsOn, isUsableIcon } from "./websites.js";

const SEARCH_DELAY_MS = 120;
// Wait for a quiet moment, but keep up with a steady stream of downloads.
const REFRESH_DELAY_MS = 40;
const REFRESH_LIMIT_MS = 250;
const CONFIRMATION_DURATION_MS = 1500;

const search = document.getElementById("search"); // Only on the downloads page.
const showCleared = document.getElementById("show-cleared"); // Only in the popup.
const FORMAT_ERROR = search
  ? "Could not read your saved format. Select a format before copying or dragging."
  : "Could not read your saved format. Choose a format in Settings.";

const format = document.getElementById("format");
const more = document.getElementById("load-more");
const list = document.getElementById("list");
const message = document.getElementById("message");
const status = document.getElementById("status");
// The popup's settings cover the list, and have their own message.
const formatMessage = document.getElementById("settings-message") ?? message;
const rowTemplate = document.getElementById("row");
const previewKey = browser.extension.inIncognitoContext ? "preview:private" : "preview:regular";

let pathFormat = "";
let entries = [];
let hasCleared = false; // The popup is hiding downloads that were cleared.
let endConfirmation = () => {};

// Only one button shows a confirmation at a time.
function confirmCopy(button, label, announcement, isCopied) {
  endConfirmation();
  const originalLabel = button.textContent;
  button.textContent = label;
  button.classList.toggle("is-copied", isCopied);
  status.textContent = announcement;

  const timer = setTimeout(() => endConfirmation(), CONFIRMATION_DURATION_MS);
  endConfirmation = () => {
    clearTimeout(timer);
    button.textContent = originalLabel;
    button.classList.remove("is-copied");
    status.textContent = "";
    endConfirmation = () => {};
  };
}

function showCopyResult(button, name, isCopied) {
  if (message.textContent === UNSAFE_PATH) message.textContent = "";
  if (isCopied) {
    confirmCopy(button, "Copied", `Copied the path of ${name}`, true);
    return;
  }
  confirmCopy(button, "Not copied", `Could not copy the path of ${name}. Try again.`, false);
}

async function copyPath({ path, name }, button) {
  if (!pathFormat) {
    message.textContent = FORMAT_ERROR;
    confirmCopy(button, "Not copied", FORMAT_ERROR, false);
    return;
  }
  try {
    await navigator.clipboard.writeText(formatPath(path, pathFormat));
    showCopyResult(button, name, true);
  } catch (error) {
    if (error instanceof RangeError) {
      message.textContent = UNSAFE_PATH;
      confirmCopy(button, "Not copied", UNSAFE_PATH, false);
      return;
    }
    console.error(error);
    showCopyResult(button, name, false);
  }
}

// Styles and dragging read these attributes, which hold the view settings.
async function applySettings() {
  const [view, savedFormat] = await Promise.all([loadView(), loadPathFormat().catch(() => "")]);
  Object.assign(document.documentElement.dataset, view);
  pathFormat = savedFormat;
  format.value = pathFormat;
  if (!pathFormat) message.textContent = FORMAT_ERROR;
  else if (message.textContent === FORMAT_ERROR) message.textContent = "";
}

// Browsers let extensions drag text but not files, so this always drags the path.
// The link tells the optional Firefox script which file to add.
function startDrag({ path, isMissing }, event) {
  if (!pathFormat) {
    event.preventDefault();
    message.textContent = FORMAT_ERROR;
    return;
  }
  const { dataTransfer } = event;
  try {
    dataTransfer.setData("text/plain", formatPath(path, pathFormat));
  } catch {
    event.preventDefault();
    message.textContent = UNSAFE_PATH;
    return;
  }
  if (!isMissing && !hasHiddenControls(path) && document.documentElement.dataset.dragged === "file") {
    dataTransfer.setData("text/uri-list", formatPath(path, "url"));
  }
}

// Hide the preview through its newest row, preserving history and the full list.
async function clearPreview() {
  const { id, startTime } = entries[0];
  await browser.storage.session.set({ [previewKey]: { id, startTime } });
}

const restorePreview = () => browser.storage.session.remove(previewKey);

function showMenu(event, row, entry) {
  showActions(event, row, entry, {
    message,
    pathFormat,
    clearPreview: search ? null : clearPreview,
    restorePreview: hasCleared ? restorePreview : null,
  });
}

function createRow(entry) {
  const row = rowTemplate.content.cloneNode(true).firstElementChild;
  const button = row.querySelector(".copy");
  const date = new Date(entry.startTime);
  const fullDate = formatDate(date);

  row.dataset.id = entry.id;
  row.title = [entry.path, entry.website, fullDate].filter(Boolean).join("\n");
  row.classList.toggle("is-missing", entry.isMissing);
  row.prepend(createFileIcon(entry));
  row.querySelector(".name").textContent = entry.name;
  row.querySelector(".folder bdi").textContent = entry.folder;
  row.querySelector(".warning").hidden = !hasHiddenControls(entry.path);
  row.querySelector(".duplicate").hidden = !entry.isDuplicate;
  row.querySelector(".missing").hidden = !entry.isMissing;
  row.querySelector("time").dateTime = entry.startTime;
  row.querySelector(".full-date").textContent = fullDate;
  row.querySelector(".short-date").textContent = formatShortDate(date);
  const file = row.querySelector(".file");
  file.setAttribute("role", "button");
  file.setAttribute("aria-label", `Open ${entry.name}`);
  file.setAttribute("aria-haspopup", "menu");
  file.setAttribute("aria-disabled", String(entry.isMissing));
  file.tabIndex = 0;
  file.addEventListener("keydown", event => {
    if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
      showMenu(event, row, entry);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (!event.repeat) openFile(entry, message);
    }
  });
  row.addEventListener("click", event => {
    if (event.button !== 0 || button.contains(event.target)) return;
    return openFile(entry, message);
  });
  row.addEventListener("contextmenu", event => {
    if (button.contains(event.target)) return;
    showMenu(event, row, entry);
  });
  button.setAttribute("aria-label", `Copy path of ${entry.name}`);
  button.addEventListener("click", () => copyPath(entry, button));
  row.addEventListener("dragstart", (event) => startDrag(entry, event));
  return row;
}

// The popup's rows are few enough for each to have its own key.
function labelNumberKey(button, number) {
  button.title = `Press ${number} to copy`;
  button.setAttribute("aria-keyshortcuts", String(number));
}

// Some keyboards type a symbol unless Shift is held, so also read the position.
const readDigit = ({ key, code, shiftKey }) =>
  Number(/^[1-9]$/.test(key) ? key : !shiftKey && /^Digit([1-9])$/.exec(code)?.[1]);

function copyNumberedRow(event) {
  if (event.ctrlKey || event.altKey || event.metaKey || event.repeat) return;
  if (list.closest?.("[hidden]") || document.querySelector("dialog[open]")) return;
  const entry = entries[readDigit(event) - 1];
  if (!entry) return;
  event.preventDefault();
  copyPath(entry, rows.get(entry.id).row.querySelector(".copy"));
}

// Retain only rendered rows. Reuse their buttons, dates and event listeners.
let rows = new Map();
function replaceRows(shownEntries, offset) {
  const focusedId = document.activeElement?.closest("li")?.dataset.id;
  const focusedControl = document.activeElement?.matches(".file") ? ".file" : ".copy";
  const next = new Map();
  for (const [i, entry] of shownEntries.entries()) {
    const old = rows.get(entry.id);
    const unchanged = old && Object.keys(entry).every((key) => old.entry[key] === entry[key]);
    const value = unchanged ? old : { entry, row: createRow(entry) };
    value.row.dataset.index = offset + i;
    value.row.setAttribute("aria-posinset", offset + i + 1);
    value.row.setAttribute("aria-setsize", more && !more.hidden ? -1 : entries.length);
    if (!search) labelNumberKey(value.row.querySelector(".copy"), i + 1);
    next.set(entry.id, value);
  }
  const nodes = Array.from(next.values(), ({ row }) => row);
  rows = next;
  if (list.children.length === nodes.length && nodes.every((row, i) => row === list.children[i])) {
    return;
  }
  list.replaceChildren(...nodes);
  if (focusedId) {
    const button = list.querySelector(`[data-id="${focusedId}"] ${focusedControl}`);
    (button ?? search)?.focus({ preventScroll: true });
  }
}

async function saveFormat() {
  if ([UNSAFE_PATH, FORMAT_ERROR].includes(message.textContent)) message.textContent = "";
  formatMessage.textContent = "";
  try {
    pathFormat = format.value;
    await savePathFormat(pathFormat);
  } catch (error) {
    console.error(error);
    pathFormat = "";
    format.value = "";
    formatMessage.textContent = "Could not save the path format. Try again.";
  }
}

// The background page owns the icon cache, including cancellation on revocation.
async function iconGeneration() {
  if (browser.extension.inIncognitoContext) return;
  try {
    if (await areWebsiteIconsOn()) return await browser.runtime.sendMessage({ type: "icon-generation" });
  } catch {
    // Optional icons must not block the list when the background is unavailable.
  }
}

async function requestIcons(visible, token) {
  if (!token) return;
  const missing = visible
    .filter(({ isPrivate, website, websiteIcon }) => !isPrivate && website && !websiteIcon)
    .map(({ id, website }) => ({ id, website }));
  if (missing.length) {
    await browser.runtime.sendMessage({ type: "find-icons", entries: missing, token });
  }
}

// The popup has five rows. The full page keeps at most one page of rows in
// the DOM, with padding for the rest of the pages already fetched.
export async function startDownloadList({ maxRows = Infinity } = {}) {
  let cursor = null;
  let request = new AbortController();
  let busy = false;
  let refreshTimer;
  let limitTimer;
  let framePending = false;
  let loadedQuery;
  let changes = new Map(); // Downloads that changed since the last read began.
  let applying = new Map(); // Changes that the current read will apply.
  let listMessage = ""; // What the list itself last said.
  const settingsApplied = applySettings();

  function render(focusIndex) {
    let offset = 0;
    if (more) {
      more.hidden = !cursor;
      more.disabled = busy;
      const height = document.documentElement.dataset.layout === "compact" ? 44 : 92;
      const firstVisible = Math.floor(-list.getBoundingClientRect().top / height);
      const anchor = focusIndex ?? firstVisible;
      offset = Math.max(0, Math.min(anchor - 12, entries.length - PAGE_SIZE));
      list.style.setProperty?.("--row-height", height + "px");
      list.style.paddingTop = offset * height + "px";
      list.style.paddingBottom = Math.max(0, entries.length - offset - PAGE_SIZE) * height + "px";
    }
    replaceRows(entries.slice(offset, offset + PAGE_SIZE), offset);
    if (focusIndex !== undefined) list.children[focusIndex - offset]?.querySelector(".copy").focus();
  }

  // Leave the result of a copy or another action in place, unless the list has
  // something to say.
  function showListMessage(text) {
    if (text || message.textContent === listMessage) message.textContent = text;
    listMessage = text;
  }

  function clearTimers() {
    clearTimeout(refreshTimer);
    clearTimeout(limitTimer);
    limitTimer = undefined;
  }

  // Abandon the current read, but keep its changes for the next one.
  function cancel() {
    request.abort();
    clearTimers();
    changes = new Map([...applying, ...changes]);
    applying = new Map();
    busy = false;
    if (more) more.disabled = true;
  }

  async function refresh({ append = false, focus = false } = {}) {
    if (append && (!cursor || busy || request.signal.aborted)) return;
    cancel();
    request = new AbortController();
    const { signal } = request;
    busy = true;
    const query = search?.value.trim() ?? "";
    const previous = append ? entries.length : 0;
    if (!append) {
      applying = changes;
      changes = new Map();
    }
    try {
      const token = await iconGeneration();
      if (signal.aborted) return;
      let fresh;
      if (!search) {
        const [items, saved] = await Promise.all([
          listDownloads(maxRows, signal), browser.storage.session.get(previewKey).catch(() => ({})), settingsApplied,
        ]);
        if (signal.aborted) return;
        const cutoff = saved[previewKey];
        const visible = cutoff ? items.filter(item => item.startTime > cutoff.startTime ||
          (item.startTime === cutoff.startTime && item.id > cutoff.id)) : items;
        hasCleared = visible.length < items.length;
        entries = visible.slice(0, maxRows);
        fresh = entries;
      } else if (!append && loadedQuery === query && entries.length > PAGE_SIZE &&
          applying.size && applying.size <= PAGE_SIZE) {
        const updated = await updateDownloads(entries, applying, { cursor, query, signal });
        if (signal.aborted) return;
        entries = updated.entries;
        fresh = updated.fresh;
      } else {
        const page = await readDownloadPage({ query, cursor: append ? cursor : null, signal });
        await settingsApplied;
        if (signal.aborted) return;
        fresh = page.entries;
        entries = append ? entries.concat(fresh) : fresh;
        cursor = page.next;
      }
      applying = new Map();
      loadedQuery = query;
      busy = false;
      // The button that brings back cleared downloads hides itself. Keep the focus.
      const wasRestoring = showCleared && document.activeElement === showCleared;
      const shouldFocus = (focus || wasRestoring) && previous < entries.length;
      render(shouldFocus ? previous : undefined);
      showListMessage(!pathFormat ? FORMAT_ERROR : entries.length ? "" :
        hasCleared ? "Preview cleared. New downloads will appear here." :
        query ? "No file names match your search." :
        "No downloads yet. Files you download appear here until you close the browser.");
      if (showCleared) showCleared.hidden = !hasCleared || entries.length > 0;
      requestIcons(fresh, token).catch(console.error);
    } catch (error) {
      if (signal.aborted) return;
      busy = false;
      if (more) more.disabled = false;
      console.error(error);
      showListMessage("Could not load your downloads. Close DownPath and open it again.");
    }
    // Loading more pages clears the timers, but does not apply any changes.
    if (changes.size) scheduleRefresh();
  }

  // What is on screen or being read is now wrong, so start again.
  function restartRefresh(delay = REFRESH_DELAY_MS) {
    cancel();
    listMessage = message.textContent; // Earlier results no longer apply either.
    refreshTimer = setTimeout(() => refresh(), delay);
  }

  // Something new can wait for the current read. Restarting that read for every
  // download in a long batch would keep the list from ever updating.
  function scheduleRefresh() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(refreshWhenFree, REFRESH_DELAY_MS);
    limitTimer ??= setTimeout(refreshWhenFree, REFRESH_LIMIT_MS);
  }

  function refreshWhenFree() {
    clearTimers();
    if (busy) scheduleRefresh();
    else refresh();
  }

  function moveFocus(event) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step || list.closest?.("[hidden]") || busy || request.signal.aborted) return;
    const active = document.activeElement;
    const start = active === search || active === document.body;
    const next = (start ? -1 : Number(active.closest("li")?.dataset.index)) + step;
    if (next >= 0 && next < entries.length) {
      event.preventDefault();
      render(next);
    } else if (next === -1 && search && !start) {
      event.preventDefault();
      search.focus();
    } else if (next === entries.length && cursor) {
      event.preventDefault();
      refresh({ append: true, focus: true });
    }
  }

  function scroll() {
    if (framePending) return;
    framePending = true;
    window.requestAnimationFrame(() => {
      framePending = false;
      if (entries.length > PAGE_SIZE) render();
      if (cursor && list.getBoundingClientRect().bottom < window.innerHeight + 350) {
        refresh({ append: true });
      }
    });
  }

  if (search) {
    search.addEventListener("input", () => restartRefresh(SEARCH_DELAY_MS));
    more.addEventListener("click", () => refresh({ append: true, focus: true }));
    window.addEventListener("scroll", scroll, { passive: true });
    window.addEventListener("resize", scroll);
    search.focus();
  } else {
    document.addEventListener("keydown", copyNumberedRow);
    showCleared.addEventListener("click", () => restorePreview().catch((error) => {
      console.error(error);
      message.textContent = "Could not show the cleared downloads. Try again.";
    }));
  }
  format.addEventListener("change", saveFormat);
  document.addEventListener("keydown", moveFocus);
  browser.storage.session.onChanged.addListener(values => {
    if (!search && values[previewKey]) restartRefresh();
    for (const key of Object.keys(values)) {
      if (!key.startsWith("deleted:")) continue;
      const id = Number(key.slice("deleted:".length));
      if (entries.some(entry => entry.id === id)) {
        changes.set(id, false);
        scheduleRefresh();
      }
    }
  });
  browser.storage.local.onChanged.addListener(async () => { await applySettings(); render(); });
  browser.downloads.onChanged.addListener(({ id, state, exists, filename, fileSize }) => {
    if (state?.current === "complete" || state?.previous === "complete" || exists || filename || fileSize) {
      if (Number.isInteger(id)) changes.set(id, false);
      scheduleRefresh();
    }
  });
  browser.downloads.onErased.addListener((id) => {
    changes.set(id, true);
    entries = entries.filter(entry => entry.id !== id);
    restartRefresh();
    render();
  });
  if (!browser.extension.inIncognitoContext) {
    let permissionRevision = 0;
    browser.storage.session.onChanged.addListener(async (changes) => {
      // Icon changes do not require fetching the download history again.
      if (!Object.keys(changes).some(key => key.startsWith("icon:"))) return;
      const revision = permissionRevision;
      if (!(await areWebsiteIconsOn()) || revision !== permissionRevision) return;
      entries = entries.map(entry => {
        const change = changes["icon:" + entry.website];
        if (!change) return entry;
        return { ...entry, websiteIcon: isUsableIcon(change.newValue) ? change.newValue : "" };
      });
      render();
    });
    browser.permissions.onRemoved.addListener(({ permissions }) => {
      if (!permissions.includes("tabs")) return;
      permissionRevision++;
      entries = entries.map(entry => ({ ...entry, websiteIcon: "" }));
      if (busy) restartRefresh();
      render();
    });
    browser.permissions.onAdded.addListener(({ permissions }) => {
      if (permissions.includes("tabs")) refresh();
    });
  }
  await refresh();
}
