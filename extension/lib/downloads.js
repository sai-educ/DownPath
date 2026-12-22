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

export async function listDownloads() {
  const [items, websites] = await Promise.all([
    browser.downloads.search(COMPLETED_NEWEST_FIRST),
    loadWebsites(),
  ]);
  const duplicateIds = findDuplicateIds(items);
  return items.map((item) => ({
    ...toEntry(item),
    isDuplicate: duplicateIds.has(item.id),
    isPrivate: item.incognito === true,
    website: websites[item.id]?.name ?? getWebsiteName(item),
    websiteIcon: websites[item.id]?.icon ?? "",
  }));
}

export async function getLatestDownload() {
  const [item] = await browser.downloads.search({ ...COMPLETED_NEWEST_FIRST, limit: 1 });
  return item ? toEntry(item) : null;
}

export function filterByName(entries, query) {
  const wanted = normalize(query.trim());
  return entries.filter(({ name }) => normalize(name).includes(wanted));
}
