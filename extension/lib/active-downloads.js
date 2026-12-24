import { splitPath } from "./paths.js";

// Firefox sends no events while a download grows, so ask for changes this often.
export const CHECK_DELAY_MS = 500;

export const byNewest = (a, b) =>
  a.startTime === b.startTime ? b.id - a.id : a.startTime > b.startTime ? -1 : 1;

// Lists the downloads that are in progress in both browsing modes.
export async function listActiveDownloads() {
  const items = await browser.downloads.search({ state: "in_progress" });
  return items.map(({ id, filename, startTime, incognito, bytesReceived, totalBytes, estimatedEndTime }) => ({
    id,
    path: filename,
    ...splitPath(filename),
    startTime,
    isPrivate: incognito,
    received: bytesReceived,
    total: totalBytes,
    endsAt: estimatedEndTime ? Date.parse(estimatedEndTime) : null,
  }));
}
