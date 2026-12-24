// Fills the toolbar icon with color while files download.
import { CHECK_DELAY_MS, listActiveDownloads } from "./active-downloads.js";
import { combineProgress } from "./progress.js";
import { loadView } from "./settings.js";

// Redraw the icon only when it changes by at least this much.
const LEVELS = 20;
const FINISHED_MS = 1000;

// Small files finish before anyone could notice, so leave the icon alone.
const MIN_AGE_MS = 400;

const SHAPE = '<path d="M1 15 5.2 1M10.8 1v9.2M6.6 6.2l4.2 4.2L15 6.2M6.6 15H15"/>';
// The shape is 14 units tall, plus half of the line's width at each end.
const FILL_BOTTOM = 16;
const FILL_HEIGHT = 16;

// The browser draws this with the colors of its own toolbar, so one icon suits
// light and dark themes. A level of null means that no size is known.
export function createProgressIcon(level) {
  const top = FILL_BOTTOM - FILL_HEIGHT * (level ?? 1);
  return "data:image/svg+xml," + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="32" height="32">' +
    "<style>g{fill:none;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}" +
    ".rest{stroke:#15141a;opacity:.35}.done{stroke:#0060df}" +
    "@media(prefers-color-scheme:dark){.rest{stroke:#fbfbfe}.done{stroke:#00ddff}}</style>" +
    `<clipPath id="level"><rect y="${top}" width="16" height="${FILL_HEIGHT}"/></clipPath>` +
    `<g class="rest">${SHAPE}</g><g class="done" clip-path="url(#level)">${SHAPE}</g></svg>`,
  );
}

function drawLevel(downloads) {
  const level = combineProgress(downloads);
  return createProgressIcon(level === null ? null : Math.floor(level * LEVELS) / LEVELS);
}

const isOldEnough = ({ startTime }) => Date.now() - Date.parse(startTime) >= MIN_AGE_MS;

const finish = (download) => {
  const size = Math.max(download.received, download.total);
  return { ...download, received: size, total: size };
};

export function startProgressIcon() {
  let timer;
  let work = Promise.resolve();
  let shown = new Map(); // The icon in each window.
  // Every download since the icon was last empty. Files that finish stay in the
  // total, so that the icon does not empty while others continue.
  let batch = new Map();

  function schedule(delay = CHECK_DELAY_MS) {
    timer ??= setTimeout(check, delay);
  }

  async function showIcons(icons) {
    const windows = await browser.windows.getAll();
    const next = new Map(windows.map(({ id, incognito }) => [id, icons.get(incognito) ?? null]));
    const changed = [...next].filter(([id, path]) => shown.get(id) !== path);
    // A window can close before its icon changes.
    await Promise.all(changed.map(([windowId, path]) => browser.action.setIcon({ windowId, path }).catch(() => {})));
    shown = next;
  }

  async function update() {
    const { showProgress } = await loadView();
    const active = showProgress ? await listActiveDownloads() : [];
    const activeIds = new Set(active.map(({ id }) => id));
    const finished = showProgress ? [...batch.values()].filter(({ id }) => !activeIds.has(id)).map(finish) : [];
    const downloads = [...finished, ...active.filter((download) => batch.has(download.id) || isOldEnough(download))];
    const icons = new Map([true, false].map((isPrivate) => {
      const mine = downloads.filter((download) => download.isPrivate === isPrivate);
      return [isPrivate, mine.length ? drawLevel(mine) : null];
    }));
    // Show a finished batch once, then forget it.
    const isRunning = ({ isPrivate }) => active.some((download) => download.isPrivate === isPrivate);
    batch = new Map(downloads.filter(isRunning).map((download) => [download.id, download]));
    await showIcons(icons);
    if (active.length) schedule();
    else if (finished.length) schedule(FINISHED_MS);
  }

  // One at a time, because each update builds on the one before.
  function check() {
    timer = undefined;
    work = work.then(update).catch((error) => {
      console.error(error);
      // Never leave an icon filled.
      if ([...shown.values()].some(Boolean)) schedule();
    });
  }

  function forget(id) {
    batch = new Map([...batch].filter(([key]) => key !== id));
    schedule();
  }

  browser.downloads.onCreated.addListener(() => schedule());
  browser.downloads.onChanged.addListener(({ id, state }) => {
    if (state?.current === "interrupted") forget(id);
    else if (state) schedule();
  });
  browser.downloads.onErased.addListener(forget);
  browser.storage.local.onChanged.addListener(({ showProgress }) => {
    if (showProgress) schedule();
  });
  // The browser may have stopped this page while an icon was filled.
  schedule();
}
