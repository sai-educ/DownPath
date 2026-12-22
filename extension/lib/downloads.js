import { splitPath } from "./paths.js";
import { getWebsiteName, loadWebsites } from "./websites.js";

// Firefox does not report when a download ended, so "newest" means the one
// that started last. Firefox's own downloads panel uses the same order.
const COMPLETED_NEWEST_FIRST = { state: "complete", orderBy: ["-startTime"] };

// Browsers save a second "a.pdf" as "a(1).pdf". This finds the "(1)".
const COPY_NUMBER = / ?\(\d+\)(?=(\.\w+){0,2}$)/;

const toEntry = ({ id, filename, startTime, exists }) => ({
  id,
  path: filename,
  ...splitPath(filename),
  startTime,
  isMissing: !exists,
});

// macOS can store "é" as two characters, so compare one common form.
const normalize = (text) => text.normalize("NFC").toLowerCase();

// Extensions cannot read files, so "the same file" means the same name, apart
// from the copy number, and the same size.
function findDuplicateIds(items) {
  const describe = ({ filename, fileSize }) =>
    `${fileSize} ${splitPath(filename).name.replace(COPY_NUMBER, "")}`;
  const candidates = items.filter(({ exists, fileSize }) => exists && fileSize > 0);
  // Items are newest first, so the oldest copy is the one that stays in the map.
  const originals = new Map(candidates.map((item) => [describe(item), item.filename]));
  const duplicates = candidates.filter((item) => originals.get(describe(item)) !== item.filename);
  return new Set(duplicates.map(({ id }) => id));
}

// Firefox can return both modes in one query. Grow the window only when
// downloads in the other mode would otherwise leave us short of results.
async function completedDownloads(isPrivate, count, filters = {}) {
  if (typeof isPrivate !== "boolean") throw new Error("Cannot determine the browsing mode");
  const query = { ...COMPLETED_NEWEST_FIRST, ...filters };
  let limit = count;
  while (true) {
    if (Number.isFinite(limit)) query.limit = limit;
    const items = await browser.downloads.search(query);
    const matching = items.filter((item) =>
      item.incognito === isPrivate && (!filters.exists || item.exists),
    );
    if (matching.length >= count || items.length < limit) return matching.slice(0, count);
    limit *= 2;
  }
}

// Ask Firefox for possible originals outside the popup instead of transferring
// the whole history. Escape literal names, allowing a copy counter before
// either extension of an archive such as file.tar.gz or at the end.
function duplicatePattern(items) {
  const patterns = new Set();
  for (const { filename, exists, fileSize } of items) {
    if (!exists || !(fileSize > 0)) continue;
    const name = splitPath(filename).name.replace(COPY_NUMBER, "");
    const parts = name.split(/(?=\.\w+(?:\.\w+)?$)/);
    const escaped = parts.map((part) => part.replace(/[.*+?^$()|[\]\\]/g, "\\$&"));
    const counter = String.raw`(?: ?\(\d+\))?`;
    patterns.add(escaped.join(counter) + counter);
  }
  return patterns.size ? String.raw`(?:^|[/\\])(?:${[...patterns].join("|")})$` : "";
}

async function duplicatesFor(items, maxRows, isPrivate) {
  if (items.length <= maxRows) return findDuplicateIds(items);
  const filenameRegex = duplicatePattern(items.slice(0, maxRows));
  if (!filenameRegex) return new Set();
  const candidates = await completedDownloads(isPrivate, Infinity, { filenameRegex, exists: true });
  return findDuplicateIds(candidates);
}

export async function listDownloads(maxRows = Infinity) {
  const isPrivate = browser.extension.inIncognitoContext;
  // One extra record drives the popup's "See more" link.
  const items = await completedDownloads(isPrivate, maxRows + 1);
  const sites = items.map(getWebsiteName);
  const [duplicateIds, icons] = await Promise.all([
    duplicatesFor(items, maxRows, isPrivate),
    isPrivate ? new Map() : loadWebsites(sites.slice(0, maxRows)),
  ]);
  return items.map((item, index) => ({
    ...toEntry(item),
    isDuplicate: duplicateIds.has(item.id),
    isPrivate,
    website: sites[index],
    websiteIcon: icons.get(sites[index]) ?? "",
  }));
}

export async function getLatestDownload(isPrivate = browser.extension.inIncognitoContext) {
  const [item] = await completedDownloads(isPrivate, 1, { exists: true });
  return item ? toEntry(item) : null;
}

const searchNames = new WeakMap();

export function filterByName(entries, query) {
  const wanted = normalize(query.trim());
  if (!wanted) return entries;
  return entries.filter((entry) => {
    if (!searchNames.has(entry)) searchNames.set(entry, normalize(entry.name));
    return searchNames.get(entry).includes(wanted);
  });
}
