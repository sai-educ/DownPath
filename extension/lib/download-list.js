// The list of downloads, shared by the popup and the downloads page.
import { formatDate, formatShortDate } from "./dates.js";
import { filterByName, listDownloads } from "./downloads.js";
import { createFileIcon } from "./file-icon.js";
import { formatPath, hasHiddenControls } from "./paths.js";
import { loadPathFormat, loadView, savePathFormat } from "./settings.js";
import { areWebsiteIconsOn } from "./websites.js";

const PAGE_SIZE = 75;
const SEARCH_DELAY_MS = 120;
const REFRESH_DELAY_MS = 40;
const CONFIRMATION_DURATION_MS = 1500;
const UNSAFE_PATH = "Cannot safely quote this path. Check the name or choose a file URL.";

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
  const [view, pathFormat] = await Promise.all([loadView(), loadPathFormat()]);
  Object.assign(document.documentElement.dataset, view);
  format.value = pathFormat;
}

// Browsers let extensions drag text but not files, so this always drags the path.
// The link tells the optional Firefox script which file to add.
function startDrag({ path, isMissing }, event) {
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

function describeResult(matchCount) {
  if (entries.length === 0) {
    return "No downloads yet. Files you download appear here until you close the browser.";
  }
  return matchCount === 0 ? "No file names match your search." : "";
}

// Up and Down move between the Copy buttons, and the search box if there is one.
function moveFocus(event) {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (!step) return;
  const stops = [search, ...list.querySelectorAll(".copy")].filter(Boolean);
  const current = stops.indexOf(document.activeElement);
  const isStarting = document.activeElement === document.body;
  const next = stops[current + step];
  if ((current !== -1 || isStarting) && next) {
    event.preventDefault();
    next.focus();
  }
}

// Retain only rendered rows. Reuse their buttons, dates and event listeners.
let rows = new Map();
function replaceRows(shownEntries) {
  const focusedId = document.activeElement?.closest("li")?.dataset.id;
  const next = new Map();
  for (const entry of shownEntries) {
    const old = rows.get(entry.id);
    const unchanged = old && Object.keys(entry).every((key) => old.entry[key] === entry[key]);
    next.set(entry.id, unchanged ? old : { entry, row: createRow(entry) });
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
  if (message.textContent === UNSAFE_PATH) message.textContent = "";
  try {
    await savePathFormat(format.value);
  } catch (error) {
    console.error(error);
    message.textContent = "Could not save the path format. Try again.";
  }
}

// The background page owns the icon cache, including cancellation on revocation.
async function requestIcons(visible) {
  const missing = visible
    .filter(({ isPrivate, website, websiteIcon }) => !isPrivate && website && !websiteIcon)
    .map(({ id, website }) => ({ id, website }));
  if (missing.length && await areWebsiteIconsOn()) {
    await browser.runtime.sendMessage({ type: "find-icons", entries: missing });
  }
}

export async function startDownloadList({ maxRows = Infinity, onRender = () => {} } = {}) {
  let visibleCount = Math.min(maxRows, PAGE_SIZE);
  let revision = 0;
  let searchTimer;
  let refreshTimer;
  const settingsApplied = applySettings();

  function render(fillIcons = false) {
    const matches = filterByName(entries, search?.value ?? "");
    const visible = matches.slice(0, visibleCount);
    replaceRows(visible);
    if (more) more.hidden = matches.length <= visibleCount;
    message.textContent = describeResult(matches.length);
    onRender(matches.length);
    if (fillIcons) requestIcons(visible).catch(console.error);
  }

  async function refresh(fillIcons) {
    const current = ++revision;
    try {
      const [results] = await Promise.all([listDownloads(maxRows), settingsApplied]);
      if (current !== revision) return;
      entries = results;
      render(fillIcons);
    } catch (error) {
      if (current !== revision) return;
      console.error(error);
      message.textContent = "Could not load your downloads. Close DownPath and open it again.";
    }
  }

  function scheduleRefresh() {
    // Invalidate in-flight results immediately, even during the debounce window.
    revision++;
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => refresh(false), REFRESH_DELAY_MS);
  }

  search?.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      visibleCount = PAGE_SIZE;
      render(true);
    }, SEARCH_DELAY_MS);
  });
  more?.addEventListener("click", () => {
    const firstNew = visibleCount;
    visibleCount += PAGE_SIZE;
    render(true);
    list.children[firstNew]?.querySelector(".copy").focus();
  });
  format.addEventListener("change", saveFormat);
  document.addEventListener("keydown", moveFocus);
  search?.focus();
  browser.storage.local.onChanged.addListener(applySettings);
  browser.downloads.onChanged.addListener(({ state, exists, filename, fileSize }) => {
    if (state?.current === "complete" || state?.previous === "complete" || exists || filename || fileSize) {
      scheduleRefresh();
    }
  });
  browser.downloads.onErased.addListener(scheduleRefresh);
  if (!browser.extension.inIncognitoContext) {
    browser.storage.session.onChanged.addListener((changes) => {
      if (entries.some(({ website }) => Object.hasOwn(changes, "icon:" + website))) scheduleRefresh();
    });
    browser.permissions.onRemoved.addListener(({ permissions }) => {
      if (!permissions.includes("tabs")) return;
      revision++;
      entries = entries.map((entry) => ({ ...entry, websiteIcon: "" }));
      render();
      scheduleRefresh();
    });
    browser.permissions.onAdded.addListener(({ permissions }) => {
      if (permissions.includes("tabs")) refresh(true);
    });
  }
  await refresh(true);
}
