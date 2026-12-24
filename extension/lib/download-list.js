// The list of downloads, shared by the popup and the downloads page.
import { formatDate, formatShortDate } from "./dates.js";
import { openFile, showActions } from "./download-actions.js";
import { PAGE_SIZE, listDownloads, readDownloadPage, updateDownloads } from "./downloads.js";
import { createFileIcon } from "./file-icon.js";
import { formatPath, hasHiddenControls } from "./paths.js";
import { loadPathFormat, loadView, savePathFormat } from "./settings.js";
import { areWebsiteIconsOn, isUsableIcon } from "./websites.js";

const SEARCH_DELAY_MS = 120;
const REFRESH_DELAY_MS = 40;
const CONFIRMATION_DURATION_MS = 1500;
const UNSAFE_PATH = "Cannot safely quote this path. Check the name or choose a file URL.";
const FORMAT_ERROR = "Could not read your saved format. Select a format before copying or dragging.";

const search = document.getElementById("search"); // Only on the downloads page.
const more = document.getElementById("load-more");
const list = document.getElementById("list");
const message = document.getElementById("message");
const format = document.getElementById("format");
const status = document.getElementById("status");
const rowTemplate = document.getElementById("row");
const previewKey = browser.extension.inIncognitoContext ? "preview:private" : "preview:regular";

let entries = [];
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
  if (!format.value) {
    showNewestResult(button, { outcome: "format-unavailable" });
    return;
  }
  try {
    await navigator.clipboard.writeText(formatPath(path, format.value));
    showCopyResult(button, name, true);
  } catch (error) {
    if (error instanceof RangeError) {
      showNewestResult(button, { outcome: "unsafe" });
      return;
    }
    console.error(error);
    showCopyResult(button, name, false);
  }
}

export function showNewestResult(button, { outcome, name }) {
  if (outcome === "format-unavailable") {
    format.value = "";
    message.textContent = FORMAT_ERROR;
    confirmCopy(button, "Not copied", FORMAT_ERROR, false);
    return;
  }
  if (outcome === "unsafe") {
    message.textContent = UNSAFE_PATH;
    confirmCopy(button, "Not copied", message.textContent, false);
    return;
  }
  if (outcome === "empty") {
    confirmCopy(button, "No files found", "No available download to copy.", false);
    return;
  }
  showCopyResult(button, name || "your newest download", outcome === "copied");
}

// Styles and dragging read these attributes, which hold the view settings.
async function applySettings() {
  const [view, pathFormat] = await Promise.all([loadView(), loadPathFormat().catch(() => "")]);
  Object.assign(document.documentElement.dataset, view);
  format.value = pathFormat;
  if (!pathFormat) message.textContent = FORMAT_ERROR;
  else if (message.textContent === FORMAT_ERROR) message.textContent = "";
}

// Browsers let extensions drag text but not files, so this always drags the path.
// The link tells the optional Firefox script which file to add.
function startDrag({ path, isMissing }, event) {
  if (!format.value) {
    event.preventDefault();
    message.textContent = FORMAT_ERROR;
    return;
  }
  const { dataTransfer } = event;
  try {
    dataTransfer.setData("text/plain", formatPath(path, format.value));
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
      showActions(event, row, entry, message, search ? null : clearPreview);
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
    showActions(event, row, entry, message, search ? null : clearPreview);
  });
  button.setAttribute("aria-label", `Copy path of ${entry.name}`);
  button.addEventListener("click", () => copyPath(entry, button));
  row.addEventListener("dragstart", (event) => startDrag(entry, event));
  return row;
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
  try {
    await savePathFormat(format.value);
  } catch (error) {
    console.error(error);
    format.value = "";
    message.textContent = "Could not save the path format. Try again.";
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
export async function startDownloadList({ maxRows = Infinity, onRender = () => {} } = {}) {
  let cursor = null;
  let request = new AbortController();
  let busy = false;
  let refreshTimer;
  let framePending = false;
  let loadedQuery;
  const changes = new Map();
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

  function cancel() {
    request.abort();
    clearTimeout(refreshTimer);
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
    try {
      const token = await iconGeneration();
      if (signal.aborted) return;
      let fresh;
      let hasHidden = false;
      if (!search) {
        const [items, saved] = await Promise.all([
          listDownloads(maxRows, signal), browser.storage.session.get(previewKey).catch(() => ({})), settingsApplied,
        ]);
        if (signal.aborted) return;
        const cutoff = saved[previewKey];
        const visible = cutoff ? items.filter(item => item.startTime > cutoff.startTime ||
          (item.startTime === cutoff.startTime && item.id > cutoff.id)) : items;
        hasHidden = visible.length < items.length;
        entries = visible.slice(0, maxRows);
        fresh = entries;
        onRender(items.length, hasHidden);
      } else if (!append && loadedQuery === query && entries.length > PAGE_SIZE &&
          changes.size && changes.size <= PAGE_SIZE) {
        const updated = await updateDownloads(entries, new Map(changes), { cursor, query, signal });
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
      changes.clear();
      loadedQuery = query;
      busy = false;
      render(focus && previous < entries.length ? previous : undefined);
      message.textContent = !format.value ? FORMAT_ERROR : entries.length ? "" :
        hasHidden ? "Preview cleared. New downloads will appear here." :
        query ? "No file names match your search." :
        "No downloads yet. Files you download appear here until you close the browser.";
      requestIcons(fresh, token).catch(console.error);
    } catch (error) {
      if (signal.aborted) return;
      busy = false;
      if (more) more.disabled = false;
      console.error(error);
      message.textContent = "Could not load your downloads. Close DownPath and open it again.";
    }
  }

  function scheduleRefresh(reset = false) {
    cancel();
    refreshTimer = setTimeout(() => refresh(), reset ? SEARCH_DELAY_MS : REFRESH_DELAY_MS);
  }

  function moveFocus(event) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step || busy || request.signal.aborted) return;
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
    search.addEventListener("input", () => scheduleRefresh(true));
    more.addEventListener("click", () => refresh({ append: true, focus: true }));
    window.addEventListener("scroll", scroll, { passive: true });
    window.addEventListener("resize", scroll);
    search.focus();
  }
  format.addEventListener("change", saveFormat);
  document.addEventListener("keydown", moveFocus);
  browser.storage.session.onChanged.addListener(values => {
    if (!search && values[previewKey]) scheduleRefresh();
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
    scheduleRefresh();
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
      if (busy) scheduleRefresh();
      render();
    });
    browser.permissions.onAdded.addListener(({ permissions }) => {
      if (permissions.includes("tabs")) refresh();
    });
  }
  await refresh();
}
