import { splitPath } from "./paths.js";

// Firefox sends no events while a download grows, so ask for changes this often.
export const CHECK_DELAY_MS = 500;

export const byNewest = (a, b) =>
  a.startTime === b.startTime ? b.id - a.id : a.startTime > b.startTime ? -1 : 1;

const toDownload = ({ id, filename, startTime, incognito, bytesReceived, totalBytes, estimatedEndTime }) => ({
  id,
  path: filename,
  ...splitPath(filename),
  startTime,
  isPrivate: incognito,
  received: bytesReceived,
  total: totalBytes,
  endsAt: estimatedEndTime ? Date.parse(estimatedEndTime) : null,
});

// Lists the downloads that are in progress in both browsing modes.
export async function listActiveDownloads() {
  const items = await browser.downloads.search({ state: "in_progress" });
  return items.map(toDownload);
}

// Only these can start again from their address. Others came from a page's
// own data, which is gone.
const isWebAddress = (url) => /^https?:\/\//i.test(url ?? "");

const isPaused = (item) => Boolean(item.paused && item.canResume);

function toHeld(item, recentStops) {
  if (!item.filename) return [];
  if (isPaused(item)) return [{ ...toDownload(item), status: "paused" }];
  if (!recentStops.has(item.id)) return [];
  return [{
    ...toDownload(item),
    status: "stopped",
    hasFailed: Boolean(item.error) && item.error !== "USER_CANCELED",
    canRetry: Boolean(item.canResume) || isWebAddress(item.url),
  }];
}

// Lists the downloads that wait, in both browsing modes. Firefox calls a paused
// download interrupted, like one that was canceled or that failed. Of those,
// only the ones that stopped a short while ago are listed.
export async function listHeldDownloads(recentStops = new Set()) {
  const items = await browser.downloads.search({ state: "interrupted" });
  return items.flatMap((item) => toHeld(item, recentStops));
}

// Continues with what has arrived, where the website allows it. Otherwise
// starts again from the address, and leaves one record of the file.
export async function retryDownload({ id, isPrivate }) {
  const [item] = await browser.downloads.search({ id });
  if (item?.id !== id || item.incognito !== isPrivate) throw new Error("This download is gone");
  if (item.canResume) {
    await browser.downloads.resume(id);
    return;
  }
  if (!isWebAddress(item.url)) throw new Error("This download has no address to start from");
  await browser.downloads.download({ url: item.url, incognito: item.incognito });
  await browser.downloads.erase({ id });
}
