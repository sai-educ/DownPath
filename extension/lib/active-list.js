// Shows the downloads in progress, above the list of finished ones. A paused
// download waits here. One that stopped stays for a while, to try it again.
import { CHECK_DELAY_MS, byNewest, listActiveDownloads, listHeldDownloads, retryDownload } from "./active-downloads.js";
import { createFileIcon } from "./file-icon.js";
import { addSample, describeProgress, formatBytes, isSizeKnown, measureSpeed } from "./progress.js";
import { filterEntries } from "./search-query.js";
import { STOPS_KEY, hasStopped, loadRecentStops } from "./stops.js";

// A click right after a row moved was probably meant for what was there before.
const MOVE_GUARD_MS = 400;

const without = (map, isRemoved) => new Map([...map].filter(([id, value]) => !isRemoved(value, id)));

// The browser's estimate is available at once. Our own needs a second or so.
function readSpeed(download, samples, now) {
  const measured = measureSpeed(samples);
  if (measured !== null || !isSizeKnown(download) || !(download.endsAt > now)) return measured;
  return (download.total - download.received) / ((download.endsAt - now) / 1000);
}

// What each row's two buttons do. A download with no status is running.
const BUTTONS = {
  running: { first: "pause", second: "cancel" },
  paused: { first: "resume", second: "cancel" },
  stopped: { first: "retry", second: "remove" },
};

const ACTIONS = {
  pause: { label: "Pause", describe: (name) => `Pause the download of ${name}`, problem: (name) => `Could not pause the download of ${name}. Try again.` },
  resume: { label: "Resume", describe: (name) => `Resume the download of ${name}`, problem: (name) => `Could not resume the download of ${name}. Try again.` },
  retry: { label: "Retry", describe: (name) => `Download ${name} again`, problem: (name) => `Could not download ${name} again. Start it from the website.` },
  cancel: { label: "Cancel", describe: (name) => `Cancel the download of ${name}`, problem: (name) => `Could not cancel the download of ${name}. Try again.` },
  remove: { label: "Remove", describe: (name) => `Remove ${name} from the list`, problem: (name) => `Could not remove ${name} from the list. Try again.` },
};

const getStatus = ({ status }) => status ?? "running";

// A waiting download has no speed. It says why it waits instead.
function describe(download, speed) {
  const status = getStatus(download);
  if (status === "stopped") return { amount: "", speed: "", left: download.hasFailed ? "Did not finish" : "Canceled" };
  if (status === "running") return describeProgress(download, speed);
  const amount = isSizeKnown(download) ? describeProgress(download, null).amount : formatBytes(download.received);
  return { amount, speed: "", left: "Paused" };
}

function showButtons(row, download) {
  const status = getStatus(download);
  row.dataset.status = status;
  for (const [place, selector] of [["first", ".pause"], ["second", ".cancel"]]) {
    const action = BUTTONS[status][place];
    const button = row.querySelector(selector);
    button.dataset.action = action;
    button.textContent = ACTIONS[action].label;
    button.setAttribute("aria-label", ACTIONS[action].describe(download.name));
    button.hidden = action === "retry" && !download.canRetry;
  }
}

function showProgress(row, download, speed) {
  const progress = describe(download, speed);
  for (const [part, text] of Object.entries(progress)) row.querySelector("." + part).textContent = text;
  showButtons(row, download);

  const isStopped = getStatus(download) === "stopped";
  const level = isSizeKnown(download) && !isStopped ? Math.min(download.received / download.total, 1) : 0;
  const fill = row.querySelector(".fill");
  fill.style.setProperty("--level", level);
  fill.setAttribute("aria-valuetext", Object.values(progress).filter(Boolean).join(", "));
  if (isSizeKnown(download) && !isStopped) fill.setAttribute("aria-valuenow", String(Math.floor(level * 100)));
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
  let held = []; // The downloads that wait, as last read.
  let isHeldOld = true; // Something changed since then.
  let observed = new Set(); // Downloads that stopped while this list was open.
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

  // Some websites cannot continue a download. Pausing one of those stops it.
  async function pause({ id, name }) {
    await browser.downloads.pause(id);
    const [item] = await browser.downloads.search({ id });
    if (item?.state === "interrupted" && !item.paused) {
      message.textContent = `${name} stopped, because this website cannot continue a download. Select Retry to start it again.`;
      return "";
    }
    return `Paused the download of ${name}`;
  }

  // Each resolves to what to announce.
  const RUN = {
    pause,
    resume: async ({ id, name }) => {
      await browser.downloads.resume(id);
      return `Resumed the download of ${name}`;
    },
    retry: async (download) => {
      await retryDownload(download);
      return `Started downloading ${download.name} again`;
    },
    cancel: async ({ id, name }) => {
      await browser.downloads.cancel(id);
      return `Canceled the download of ${name}`;
    },
    remove: async ({ id, name }) => {
      await browser.downloads.erase({ id });
      return `Removed ${name} from the list`;
    },
  };

  async function run(action, download) {
    try {
      const announcement = await RUN[action](download);
      if (announcement) status.textContent = announcement;
    } catch (error) {
      console.error(error);
      message.textContent = ACTIONS[action].problem(download.name);
    }
    isHeldOld = true;
  }

  function createActiveRow(download) {
    const row = template.content.cloneNode(true).firstElementChild;
    row.dataset.id = download.id;
    row.title = download.path;
    row.prepend(createFileIcon(download));
    row.querySelector(".name").textContent = download.name;
    row.querySelector(".fill").setAttribute("aria-label", `Progress of ${download.name}`);
    for (const button of [row.querySelector(".pause"), row.querySelector(".cancel")]) {
      button.addEventListener("click", (event) => {
        if (isStrayClick(event, row)) return;
        // The button changes with the download, so ask what it does now.
        return run(button.dataset.action, shown.get(download.id)?.download ?? download);
      });
    }
    showButtons(row, download);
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
    (row === focusedRow ? focused : row?.querySelector("button:not([hidden])"))?.focus({ preventScroll: true });
  }

  // The oldest comes first, so that a long download keeps its place while small
  // ones come and go below it.
  function render() {
    const hadRows = hasRows();
    const downloads = [...shown.values()].map(({ download }) => download).sort((a, b) => byNewest(b, a));
    const rows = filterEntries(downloads, search?.value ?? "").map(({ id }) => shown.get(id).row);
    if (rows.length !== list.children.length || rows.some((row, i) => row !== list.children[i])) replaceRows(rows);
    if (hadRows !== hasRows()) onChange();
  }

  function update(next) {
    shown = next;
    render();
  }

  const isActive = (id) => shown.has(id) && !shown.get(id).isFinished;

  const isRunning = ({ isFinished, download }) => !isFinished && getStatus(download) === "running";

  // The download is no longer in progress. Show the finished file, or remove it.
  async function settle(id) {
    try {
      const [item] = await browser.downloads.search({ id });
      if (item?.state === "in_progress" || (item?.paused && item.canResume)) return;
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

  // The waiting downloads change only when something happens to one of them,
  // so they are not read again with every look at the running ones.
  async function readHeld() {
    if (!isHeldOld) return held;
    isHeldOld = false;
    try {
      const recent = await loadRecentStops().catch(() => new Set());
      held = await listHeldDownloads(new Set([...recent, ...observed]));
    } catch (error) {
      isHeldOld = true;
      throw error;
    }
    return held;
  }

  async function check() {
    clearTimeout(timer);
    timer = undefined;
    const currentCheck = ++latestCheck;
    try {
      const [running, waiting] = await Promise.all([listActiveDownloads(), readHeld()]);
      if (currentCheck !== latestCheck) return;
      const now = Date.now();
      // A download that runs again is no longer waiting.
      const downloads = new Map([...waiting, ...running].map((download) => [download.id, download]));
      const active = new Map([...downloads.values()]
        .filter(({ isPrivate }) => isPrivate === browser.extension.inIncognitoContext)
        .map((download) => {
          const { samples = [], row } = isActive(download.id) ? shown.get(download.id) : {};
          const sample = { time: now, received: download.received };
          return [download.id, {
            download,
            row: row ?? createActiveRow(download),
            samples: getStatus(download) === "running" ? addSample(samples, sample) : [],
          }];
        }));
      for (const { download, row, samples } of active.values()) {
        showProgress(row, download, readSpeed(download, samples, now));
      }
      forgetFailures((id) => active.has(id) && isRunning(active.get(id)));
      const others = without(shown, (value, id) => active.has(id));
      update(new Map([...active, ...others]));
      await Promise.all([...others.keys()].filter(isActive).map(settle));
    } catch (error) {
      console.error(error);
    }
    if ([...shown.values()].some(isRunning)) schedule();
  }

  // Look again at once, because a row and its buttons are about to change.
  function recheck() {
    isHeldOld = true;
    return check();
  }

  // The download stopped while this list was open. It stays, to try it again.
  async function stop(id) {
    observed = new Set([...observed, id]);
    try {
      const name = isActive(id) ? shown.get(id).download.name : "";
      const [item] = name ? await browser.downloads.search({ id }) : [];
      if (item?.state === "interrupted" && item.error && item.error !== "USER_CANCELED") {
        setFailures(new Map([...failures, [id, name]]));
      }
    } catch (error) {
      console.error(error);
    }
    return recheck();
  }

  // Start with a short wait, so that small files do not flash past.
  browser.downloads.onCreated.addListener(schedule);
  browser.downloads.onChanged.addListener((change) => {
    const { id, state, exists, paused } = change;
    if (state?.current === "in_progress") {
      observed = new Set([...observed].filter((key) => key !== id));
      // A new download waits a moment. One that is shown changes its buttons.
      if (shown.has(id)) return recheck();
      isHeldOld = true;
      schedule();
    } else if (hasStopped(change)) return stop(id);
    else if (paused) return recheck();
    else if (state && isActive(id)) return settle(id);
    else if (exists) return updateFinished(id);
  });
  browser.downloads.onErased.addListener((id) => {
    isHeldOld = true;
    observed = new Set([...observed].filter((key) => key !== id));
    forgetFailures((key) => key === id);
    update(without(shown, (value, key) => key === id));
  });
  // The background page notes each stop, also while no list is open.
  browser.storage.session.onChanged.addListener((changes) => {
    if (changes[STOPS_KEY] && !document.hidden) return recheck();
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
