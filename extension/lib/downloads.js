import { splitPath } from "./paths.js";
import { getWebsiteName, loadWebsites } from "./websites.js";

export const PAGE_SIZE = 75;
const COPY_NUMBER = / ?\(\d+\)(?=(\.\w+){0,2}$)/;
const normalize = (text) => text.normalize("NFC").toLowerCase();
const literal = (text) => text.replace(/[.*+?^$()|[\]\\]/g, "\\$&");

const toEntry = ({ id, filename, startTime, exists }) => ({
  id,
  path: filename,
  ...splitPath(filename),
  startTime,
  isMissing: !exists,
});

// Firefox sorts before applying the limit. Put our mode first, including all
// regular containers. Independently verify every result before using it.
async function completedDownloads(isPrivate, limit, filters = {}, oldest = false) {
  if (typeof isPrivate !== "boolean") throw new Error("Cannot determine the browsing mode");
  const items = await browser.downloads.search({
    state: "complete",
    orderBy: [isPrivate ? "-incognito" : "incognito", oldest ? "startTime" : "-startTime", oldest ? "id" : "-id"],
    limit,
    ...filters,
  });
  return items.filter(item => item.incognito === isPrivate && (!filters.exists || item.exists));
}

const baseName = (item) => splitPath(item.filename).name.replace(COPY_NUMBER, "");
const duplicateKey = (item) => item.fileSize + " " + baseName(item);
const canCompare = (item) => item.exists && item.fileSize > 0;

function duplicatePattern(names) {
  const counter = String.raw`(?: ?\(\d+\))?`;
  const patterns = [...names].map(name => {
    const parts = name.split(/(?=\.\w+(?:\.\w+)?$)/);
    return parts.map(literal).join(counter) + counter;
  });
  return String.raw`(?:^|[/\\])(?:${patterns.join("|")})$`;
}

// Only the earliest path per name and size matters. Remove resolved groups
// from subsequent queries so a popular name cannot crowd out the others.
async function originalsFor(items, isPrivate, entireHistory) {
  const candidates = items.filter(canCompare);
  const originals = new Map();
  if (entireHistory) {
    for (const item of candidates) originals.set(duplicateKey(item), item.filename);
    return originals;
  }
  const pending = new Map(candidates.map(item => [duplicateKey(item), item]));
  while (pending.size) {
    const names = new Set([...pending.values()].map(baseName));
    const limit = pending.size + 1;
    const matches = await completedDownloads(isPrivate, limit, {
      filenameRegex: duplicatePattern(names), exists: true,
    }, true);
    const previous = pending.size;
    for (const match of matches) {
      const key = duplicateKey(match);
      if (pending.delete(key)) originals.set(key, match.filename);
    }
    if (matches.length < limit) break;
    if (pending.size === previous) {
      // An older file can have the same name but a different size.
      const [key, item] = pending.entries().next().value;
      const [first] = await completedDownloads(isPrivate, 1, {
        filenameRegex: duplicatePattern([baseName(item)]), fileSize: item.fileSize, exists: true,
      }, true);
      if (first && duplicateKey(first) === key) originals.set(key, first.filename);
      pending.delete(key);
    }
  }
  return originals;
}

async function describe(items, isPrivate, entireHistory) {
  const sites = items.map(getWebsiteName);
  const [originals, icons] = await Promise.all([
    originalsFor(items, isPrivate, entireHistory),
    isPrivate ? new Map() : loadWebsites(sites),
  ]);
  return items.map((item, i) => {
    const original = canCompare(item) && originals.get(duplicateKey(item));
    return {
      ...toEntry(item),
      isDuplicate: Boolean(original && original !== item.filename),
      isPrivate,
      website: sites[i],
      websiteIcon: icons.get(sites[i]) ?? "",
    };
  });
}

export async function listDownloads(maxRows = PAGE_SIZE) {
  const isPrivate = browser.extension.inIncognitoContext;
  const items = await completedDownloads(isPrivate, maxRows + 1);
  const entries = await describe(items.slice(0, maxRows), isPrivate, items.length <= maxRows);
  // The popup uses one extra result only to decide whether to offer See more.
  if (items.length > maxRows) entries.push(toEntry(items[maxRows]));
  return entries;
}

function searchPattern(query) {
  const variants = new Set([query.normalize("NFC"), query.normalize("NFD")]);
  return "(?:" + [...variants].map(literal).join("|") + ")";
}

// Firefox's startedBefore is inclusive. Replay only the last millisecond
// and skip the IDs already returned at that boundary.
function after(cursor, items) {
  const last = items.at(-1);
  const count = items.filter(item => item.startTime === last.startTime).length;
  const overlap = cursor?.time === last.startTime ? cursor.count : 0;
  return { time: last.startTime, id: last.id, count: overlap + count };
}

export async function readDownloadPage({ cursor = null, query = "", signal } = {}) {
  const isPrivate = browser.extension.inIncognitoContext;
  const wanted = normalize(query.trim());
  const filters = wanted ? { filenameRegex: searchPattern(wanted) } : {};
  const firstPage = !cursor;
  const items = [];
  let next = null;
  while (items.length < PAGE_SIZE) {
    signal?.throwIfAborted();
    if (cursor) filters.startedBefore = cursor.time;
    const limit = PAGE_SIZE + 1 + (cursor?.count ?? 0);
    const raw = await completedDownloads(isPrivate, limit, filters);
    const fresh = cursor ? raw.filter(item =>
      item.startTime !== cursor.time || item.id < cursor.id,
    ) : raw;
    if (!fresh.length) break;
    // A filenameRegex can also match a folder. Check the basename locally.
    const matches = wanted
      ? fresh.filter(item => normalize(splitPath(item.filename).name).includes(wanted))
      : fresh;
    const remaining = PAGE_SIZE - items.length;
    items.push(...matches.slice(0, remaining));
    if (matches.length > remaining) {
      next = after(cursor, fresh.slice(0, fresh.indexOf(items.at(-1)) + 1));
      break;
    }
    if (raw.length < limit) break;
    cursor = after(cursor, fresh);
    if (items.length === PAGE_SIZE) next = cursor;
  }
  signal?.throwIfAborted();
  return { entries: await describe(items, isPrivate, firstPage && !next && !wanted), next };
}

export async function getLatestDownload(isPrivate = browser.extension.inIncognitoContext) {
  const [item] = await completedDownloads(isPrivate, 1, { exists: true });
  return item ? toEntry(item) : null;
}

export function filterByName(entries, query) {
  const wanted = normalize(query.trim());
  return wanted ? entries.filter(({ name }) => normalize(name).includes(wanted)) : entries;
}
