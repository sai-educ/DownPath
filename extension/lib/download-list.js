// The list of downloads, shared by the popup and the downloads page.
import { formatDate, formatShortDate } from "./dates.js";
import { filterByName, listDownloads } from "./downloads.js";
import { createFileIcon } from "./file-icon.js";
import { formatPath } from "./paths.js";
import { loadPathFormat, loadView, savePathFormat } from "./settings.js";
import { findMissingIcons } from "./websites.js";

const CONFIRMATION_DURATION_MS = 1500;

const search = document.getElementById("search"); // Only on the downloads page.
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
    console.error(error);
    showCopyResult(button, name, false);
  }
}

export function showNewestResult(button, { outcome, name }) {
  if (outcome === "empty") {
    confirmCopy(button, "No files yet", "There is no download to copy yet.", false);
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
function startDrag({ path }, { dataTransfer }) {
  dataTransfer.setData("text/plain", formatPath(path, format.value));
  if (document.documentElement.dataset.dragged === "file") {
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
  const stops = [search, ...list.querySelectorAll(".copy")].filter(Boolean);
  const current = stops.indexOf(document.activeElement);
  const isStarting = document.activeElement === document.body;
  const next = stops[current + step];
  if ((current !== -1 || isStarting) && next) {
    event.preventDefault();
    next.focus();
  }
}

// Drawing the list again replaces its buttons, so put the focus back.
function replaceRows(shownEntries) {
  const focusedId = document.activeElement?.closest("li")?.dataset.id;
  list.replaceChildren(...shownEntries.map(createRow));
  if (focusedId) {
    const button = list.querySelector(`[data-id="${focusedId}"] .copy`);
    (button ?? search)?.focus();
  }
}

async function saveFormat() {
  try {
    await savePathFormat(format.value);
  } catch (error) {
    console.error(error);
    message.textContent = "Could not save the path format. Try again.";
  }
}

// Shows up to maxRows downloads, then tells onRender how many matched.
export async function startDownloadList({ maxRows = Infinity, onRender = () => {} } = {}) {
  const render = () => {
    const matches = filterByName(entries, search?.value ?? "");
    replaceRows(matches.slice(0, maxRows));
    message.textContent = describeResult(matches.length);
    onRender(matches.length);
  };
  // Both load at the same time, but rows wait for the settings, or they would jump.
  const settingsApplied = applySettings();
  const refresh = async () => {
    try {
      [entries] = await Promise.all([listDownloads(), settingsApplied]);
      render();
    } catch (error) {
      console.error(error);
      message.textContent = "Could not load your downloads. Close DownPath and open it again.";
    }
  };

  search?.addEventListener("input", render);
  format.addEventListener("change", saveFormat);
  document.addEventListener("keydown", moveFocus);
  search?.focus();
  await refresh();
  // Keeps the list and its look current while it is open.
  browser.storage.local.onChanged.addListener(applySettings);
  browser.downloads.onChanged.addListener(refresh);
  browser.downloads.onErased.addListener(refresh);
  browser.storage.session.onChanged.addListener(refresh);
  // After the list is on screen, so it never waits for this.
  findMissingIcons(entries).catch(console.error);
}
