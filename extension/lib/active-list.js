// Shows the downloads in progress, above the list of finished ones.
import { CHECK_DELAY_MS, byNewest, listActiveDownloads } from "./active-downloads.js";
import { filterByName } from "./downloads.js";
import { createFileIcon } from "./file-icon.js";
import { addSample, describeProgress, isSizeKnown, measureSpeed } from "./progress.js";

// A click right after a row moved was probably meant for what was there before.
const MOVE_GUARD_MS = 400;

const without = (map, isRemoved) => new Map([...map].filter(([id, value]) => !isRemoved(value, id)));

// The browser's estimate is available at once. Our own needs a second or so.
function readSpeed(download, samples, now) {
  const measured = measureSpeed(samples);
  if (measured !== null || !isSizeKnown(download) || !(download.endsAt > now)) return measured;
  return (download.total - download.received) / ((download.endsAt - now) / 1000);
}

function showProgress(row, download, speed) {
  const progress = describeProgress(download, speed);
  for (const [part, text] of Object.entries(progress)) row.querySelector("." + part).textContent = text;

  const level = isSizeKnown(download) ? Math.min(download.received / download.total, 1) : 0;
  const fill = row.querySelector(".fill");
  fill.style.setProperty("--level", level);
  fill.setAttribute("aria-valuetext", Object.values(progress).filter(Boolean).join(", "));
  if (isSizeKnown(download)) fill.setAttribute("aria-valuenow", String(Math.floor(level * 100)));
  else fill.removeAttribute("aria-valuenow");
}

// createRow and readEntry make the normal row of a finished file. isListed says
// whether the list below already has it.
export function createActiveList({ createRow, readEntry, isListed, onChange }) {
  const list = document.getElementById("active");
  const template = document.getElementById("active-row");
  const message = document.getElementById("message");
  const status = document.getElementById("status");
  const search = document.getElementById("search"); // Only on the downloads page.

  let shown = new Map();
  let timer;
  let latestCheck = 0;
  let failures = new Map(); // The names of downloads that did not finish.
  let failureMessage = "";
  const movedAt = new WeakMap(); // When each row last moved on the screen.

  const hasRows = () => list.children.length > 0;

  function markMoved(rows) {
    for (const row of rows) movedAt.set(row, Date.now());
  }

  // Keys always act on the focused row, wherever it is. They have no click count.
  const isStrayClick = ({ detail }, row) => detail > 0 && Date.now() - movedAt.get(row) < MOVE_GUARD_MS;

  // A new failure replaces any message. A solved one only updates its own.
  function setFailures(next) {
    const isNew = next.size > failures.size;
    const [name] = next.values();
    const text = next.size > 1 ? `Could not finish downloading ${next.size} files.` :
      next.size ? `Could not finish downloading ${name}.` : "";
    if (isNew || message.textContent === failureMessage) message.textContent = text;
    failures = next;
    failureMessage = text;
  }

  async function cancel({ id, name }) {
    try {
      await browser.downloads.cancel(id);
      status.textContent = `Canceled the download of ${name}`;
    } catch (error) {
      console.error(error);
      message.textContent = `Could not cancel the download of ${name}. Try again.`;
    }
  }

  function createActiveRow(download) {
    const row = template.content.cloneNode(true).firstElementChild;
    const button = row.querySelector(".cancel");
    row.dataset.id = download.id;
    row.title = download.path;
    row.prepend(createFileIcon(download));
    row.querySelector(".name").textContent = download.name;
    row.querySelector(".fill").setAttribute("aria-label", `Progress of ${download.name}`);
    button.setAttribute("aria-label", `Cancel the download of ${download.name}`);
    button.addEventListener("click", (event) => {
      if (!isStrayClick(event, row)) return cancel(download);
    });
    return row;
  }

  // Keep the focus on the same download. Pressing Enter must never cancel another.
  function replaceRows(rows) {
    const focused = document.activeElement;
    const focusedRow = focused?.closest?.("li");
    const hadFocus = focusedRow?.parentElement === list;
    const places = new Map([...list.children].map((row) => [row, row.offsetTop]));
    list.replaceChildren(...rows);
    list.hidden = rows.length === 0;
    markMoved(rows.filter((row) => places.get(row) !== row.offsetTop));
    if (!hadFocus) return;
    const row = rows.find(({ dataset }) => dataset.id === focusedRow.dataset.id);
    (row === focusedRow ? focused : row?.querySelector("button"))?.focus({ preventScroll: true });
  }

  // The oldest comes first, so that a long download keeps its place while small
  // ones come and go below it.
  function render() {
    const hadRows = hasRows();
    const downloads = [...shown.values()].map(({ download }) => download).sort((a, b) => byNewest(b, a));
    const rows = filterByName(downloads, search?.value ?? "").map(({ id }) => shown.get(id).row);
    if (rows.length !== list.children.length || rows.some((row, i) => row !== list.children[i])) replaceRows(rows);
    if (hadRows !== hasRows()) onChange();
  }

  function update(next) {
    shown = next;
    render();
  }

  const isActive = (id) => shown.has(id) && !shown.get(id).isFinished;

  // The download is no longer in progress. Show the finished file, or remove it.
  async function settle(id) {
    try {
      const [item] = await browser.downloads.search({ id });
      if (item?.state === "in_progress") return;
      const isDone = item?.state === "complete" && !isListed(id);
      const entry = isDone ? await readEntry(id) : null;
      if (!isActive(id)) return;
      const { download } = shown.get(id);
      if (entry && !isListed(id)) {
        update(new Map([...shown, [id, { download, row: createRow(entry), isFinished: true }]]));
        return;
      }
      update(without(shown, (value, key) => key === id));
      if (item?.state === "interrupted" && item.error && item.error !== "USER_CANCELED") {
        setFailures(new Map([...failures, [id, download.name]]));
      }
    } catch (error) {
      console.error(error);
    }
  }

  // The finished file was deleted, or came back.
  async function updateFinished(id) {
    if (!shown.get(id)?.isFinished) return;
    try {
      const entry = await readEntry(id);
      const old = shown.get(id);
      if (entry && old?.isFinished) update(new Map([...shown, [id, { ...old, row: createRow(entry) }]]));
    } catch (error) {
      console.error(error);
    }
  }

  const forgetFailures = (isSolved) => {
    if ([...failures.keys()].some(isSolved)) setFailures(without(failures, (name, id) => isSolved(id)));
  };

  function schedule() {
    if (!document.hidden) timer ??= setTimeout(check, CHECK_DELAY_MS);
  }

  async function check() {
    clearTimeout(timer);
    timer = undefined;
    const currentCheck = ++latestCheck;
    try {
      const downloads = await listActiveDownloads();
      if (currentCheck !== latestCheck) return;
      const now = Date.now();
      const active = new Map(downloads
        .filter(({ isPrivate }) => isPrivate === browser.extension.inIncognitoContext)
        .map((download) => {
          const { samples = [], row } = isActive(download.id) ? shown.get(download.id) : {};
          return [download.id, {
            download,
            row: row ?? createActiveRow(download),
            samples: addSample(samples, { time: now, received: download.received }),
          }];
        }));
      for (const { download, row, samples } of active.values()) {
        showProgress(row, download, readSpeed(download, samples, now));
      }
      forgetFailures((id) => active.has(id));
      const others = without(shown, (value, id) => active.has(id));
      update(new Map([...active, ...others]));
      await Promise.all([...others.keys()].filter(isActive).map(settle));
    } catch (error) {
      console.error(error);
    }
    if ([...shown.keys()].some(isActive)) schedule();
  }

  // Start with a short wait, so that small files do not flash past.
  browser.downloads.onCreated.addListener(schedule);
  browser.downloads.onChanged.addListener(({ id, state, exists }) => {
    if (state?.current === "in_progress") schedule();
    else if (state && isActive(id)) return settle(id);
    else if (exists) return updateFinished(id);
  });
  browser.downloads.onErased.addListener((id) => {
    forgetFailures((key) => key === id);
    update(without(shown, (value, key) => key === id));
  });
  // A message above the list moves every row.
  new ResizeObserver(() => markMoved(list.children)).observe(message);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) return check();
  });
  search?.addEventListener("input", render);

  return {
    start: check,
    hasRows,
    updateFinished,
    // The list below shows these now.
    drop: (entries) => {
      const ids = new Set(entries.map(({ id }) => id));
      if ([...shown.keys()].some((id) => ids.has(id))) update(without(shown, (value, id) => ids.has(id)));
    },
    clearFinished: () => update(without(shown, ({ isFinished }) => isFinished)),
  };
}
