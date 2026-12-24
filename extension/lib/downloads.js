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
  const matches = items.filter(item => item.incognito === isPrivate && (!filters.exists || item.exists));
  if (!matches.length) return matches;
  const keys = matches.map(item => "deleted:" + item.id);
  const deleted = await browser.storage.session.get(keys).catch(() => ({}));
  return matches.map(item => deleted["deleted:" + item.id] ? { ...item, exists: false } : item);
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
async function originalsFor(items, isPrivate, entireHistory, signal) {
  const candidates = items.filter(canCompare);
  const originals = new Map();
  if (entireHistory) {
    for (const item of candidates) originals.set(duplicateKey(item), item);
    return originals;
  }
  const pending = new Map(candidates.map(item => [duplicateKey(item), item]));
  let cursor;
  while (pending.size) {
    signal?.throwIfAborted();
    const names = new Set([...pending.values()].map(baseName));
    const sizes = new Set([...pending.values()].map(item => item.fileSize));
    // Firefox matches names case-insensitively. Page past other spellings
    // and sizes in bulk until we find each exact original or run out.
    const limit = cursor ? PAGE_SIZE * 2 + cursor.count : pending.size + 1;
    const matches = await completedDownloads(isPrivate, limit, {
      filenameRegex: duplicatePattern(names), exists: true,
      ...(sizes.size === 1 && { fileSize: sizes.values().next().value }),
      ...(cursor && { startedAfter: cursor.time }),
    }, true);
    const fresh = cursor ? matches.filter(item =>
      item.startTime !== cursor.time || item.id > cursor.id,
    ) : matches;
    for (const match of fresh) {
      const key = duplicateKey(match);
      if (match.exists && pending.delete(key)) originals.set(key, match);
    }
    if (!fresh.length || matches.length < limit) break;
    cursor = after(cursor, fresh);
  }
  return originals;
}

function duplicateInfo(item, originals) {
  if (!canCompare(item)) return { isDuplicate: false };
  const original = originals.get(duplicateKey(item));
  return {
    fileSize: item.fileSize,
    originalId: original?.id,
    isDuplicate: Boolean(original && original.filename !== item.filename),
  };
}

async function describe(items, isPrivate, entireHistory, signal) {
  const sites = items.map(getWebsiteName);
  const [originals, icons] = await Promise.all([
    originalsFor(items, isPrivate, entireHistory, signal),
    isPrivate ? new Map() : loadWebsites(sites),
  ]);
  return items.map((item, i) => {
    return {
      ...toEntry(item),
      ...duplicateInfo(item, originals),
      isPrivate,
      website: sites[i],
      websiteIcon: icons.get(sites[i]) ?? "",
    };
  });
}

export async function listDownloads(maxRows = PAGE_SIZE, signal) {
  const isPrivate = browser.extension.inIncognitoContext;
  const items = await completedDownloads(isPrivate, maxRows + 1);
  const entries = await describe(items.slice(0, maxRows), isPrivate, items.length <= maxRows, signal);
  // The popup uses one extra result only to decide whether to offer See more.
  if (items.length > maxRows) entries.push(toEntry(items[maxRows]));
  return entries;
}

function searchPattern(query) {
  const variants = new Set([query.normalize("NFC"), query.normalize("NFD")]);
  const word = "(?:" + [...variants].map(literal).join("|") + ")";
  // Match only the final path component, including literal backslashes on
  // Unix. Searching for "downloads" must not return every file in that folder.
  return String.raw`^(?:/[\s\S]*${word}[^/]*|[^/][\s\S]*${word}[^\\]*)$`;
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
  return { entries: await describe(items, isPrivate, firstPage && !next && !wanted, signal), next };
}

// Update a long, already loaded list without re-reading all its pages. The
// cursor stays at the same time/ID boundary, even when its row was erased.
export async function updateDownloads(entries, changes, { cursor, query, signal }) {
  const isPrivate = browser.extension.inIncognitoContext;
  const items = [];
  for (const [id, erased] of changes) {
    if (erased) continue;
    signal.throwIfAborted();
    const [item] = await completedDownloads(isPrivate, 1, { id });
    if (item?.id !== id || item.state !== "complete") continue;
    if (cursor && (item.startTime < cursor.time ||
        (item.startTime === cursor.time && id < cursor.id))) continue;
    items.push(item);
  }

  // The original can be outside the loaded pages or excluded by search.
  const keys = new Set(items.filter(canCompare).map(duplicateKey));
  const retained = entries.filter(entry => !changes.has(entry.id));
  const affected = new Map();
  for (const entry of retained) {
    if (!entry.fileSize) continue;
    const item = { filename: entry.path, fileSize: entry.fileSize, exists: true };
    if (changes.has(entry.originalId) || keys.has(duplicateKey(item))) affected.set(entry.id, item);
  }
  const [updated, originals] = await Promise.all([
    describe(items, isPrivate, false, signal),
    originalsFor([...affected.values()], isPrivate, false, signal),
  ]);
  const fresh = filterByName(updated, query);
  const merged = retained.map(entry => affected.has(entry.id)
    ? { ...entry, ...duplicateInfo(affected.get(entry.id), originals) } : entry);
  if (fresh.length) {
    merged.push(...fresh);
    merged.sort((a, b) => a.startTime === b.startTime ? b.id - a.id : a.startTime > b.startTime ? -1 : 1);
  }
  return { entries: merged, fresh };
}

export async function getLatestDownload(isPrivate = browser.extension.inIncognitoContext) {
  // Usually only one record is needed. Firefox may still list a file we deleted.
  for (let limit = 1; ; limit *= 2) {
    const items = await completedDownloads(isPrivate, limit, { exists: true });
    const item = items.find(item => item.exists);
    if (item) return toEntry(item);
    if (items.length < limit) return null;
  }
}

export function filterByName(entries, query) {
  const wanted = normalize(query.trim());
  return wanted ? entries.filter(({ name }) => normalize(name).includes(wanted)) : entries;
}
