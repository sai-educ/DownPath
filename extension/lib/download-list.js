// The list of downloads, shared by the popup and the downloads page.
import { formatDate, formatShortDate } from "./dates.js";
import { PAGE_SIZE, listDownloads, readDownloadPage } from "./downloads.js";
import { createFileIcon } from "./file-icon.js";
import { formatPath, hasHiddenControls } from "./paths.js";
import { loadPathFormat, loadView, savePathFormat } from "./settings.js";
import { areWebsiteIconsOn } from "./websites.js";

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
  button.setAttribute("aria-label", `Copy path of ${entry.name}`);
  button.addEventListener("click", () => copyPath(entry, button));
  row.addEventListener("dragstart", (event) => startDrag(entry, event));
  return row;
}

// Retain only rendered rows. Reuse their buttons, dates and event listeners.
let rows = new Map();
function replaceRows(shownEntries, offset) {
  const focusedId = document.activeElement?.closest("li")?.dataset.id;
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
    const button = list.querySelector(`[data-id="${focusedId}"] .copy`);
    (button ?? search)?.focus();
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
async function requestIcons(visible, signal) {
  const missing = visible
    .filter(({ isPrivate, website, websiteIcon }) => !isPrivate && website && !websiteIcon)
    .map(({ id, website }) => ({ id, website }));
  if (missing.length && await areWebsiteIconsOn() && !signal.aborted) {
    await browser.runtime.sendMessage({ type: "find-icons", entries: missing });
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

  async function refresh({ append = false, focus = false, reset = false } = {}) {
    if (append && (!cursor || busy || request.signal.aborted)) return;
    cancel();
    request = new AbortController();
    const { signal } = request;
    busy = true;
    const query = search?.value.trim() ?? "";
    const previous = append ? entries.length : 0;
    try {
      if (!search) {
        const [items] = await Promise.all([listDownloads(maxRows), settingsApplied]);
        if (signal.aborted) return;
        entries = items.slice(0, maxRows);
        onRender(items.length);
      } else {
        // Keep the scroll position on live updates. Initial loads and searches
        // always request just the first page.
        const target = reset || append ? PAGE_SIZE : Math.max(PAGE_SIZE, entries.length);
        let next = append ? cursor : null;
        const items = [];
        do {
          const page = await readDownloadPage({ query, cursor: next, signal });
          if (signal.aborted) return;
          items.push(...page.entries);
          next = page.next;
        } while (next && items.length < target);
        await settingsApplied;
        if (signal.aborted) return;
        entries = append ? entries.concat(items) : items;
        cursor = next;
      }
      busy = false;
      render(focus && previous < entries.length ? previous : undefined);
      message.textContent = !format.value ? FORMAT_ERROR : entries.length ? "" :
        query ? "No file names match your search." :
        "No downloads yet. Files you download appear here until you close the browser.";
      requestIcons(entries.slice(previous, previous + PAGE_SIZE), signal).catch(console.error);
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
    refreshTimer = setTimeout(() => refresh({ reset }), reset ? SEARCH_DELAY_MS : REFRESH_DELAY_MS);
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
  browser.storage.local.onChanged.addListener(async () => { await applySettings(); render(); });
  browser.downloads.onChanged.addListener(({ state, exists, filename, fileSize }) => {
    if (state?.current === "complete" || state?.previous === "complete" || exists || filename || fileSize) {
      scheduleRefresh();
    }
  });
  browser.downloads.onErased.addListener((id) => {
    entries = entries.filter(entry => entry.id !== id);
    scheduleRefresh();
    render();
  });
  if (!browser.extension.inIncognitoContext) {
    browser.storage.session.onChanged.addListener((changes) => {
      // Icon changes do not require fetching the download history again.
      entries = entries.map(entry => {
        const change = changes["icon:" + entry.website];
        return change ? { ...entry, websiteIcon: change.newValue ?? "" } : entry;
      });
      render();
    });
    browser.permissions.onRemoved.addListener(({ permissions }) => {
      if (!permissions.includes("tabs")) return;
      entries = entries.map(entry => ({ ...entry, websiteIcon: "" }));
      scheduleRefresh();
      render();
    });
    browser.permissions.onAdded.addListener(({ permissions }) => {
      if (permissions.includes("tabs")) refresh();
    });
  }
  await refresh();
}
