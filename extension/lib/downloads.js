import { byNewest } from "./active-downloads.js";
import { createDuplicateIndex, duplicateKey, duplicatePattern, escapePattern, startedBefore } from "./duplicates.js";
import { mayBeWebPage } from "./file-types.js";
import { splitPath } from "./paths.js";
import { filterEntries, isEmptyQuery, matchesQuery, parseQuery } from "./search-query.js";
import { getWebsiteName, loadWebsites } from "./websites.js";

export const PAGE_SIZE = 75;

const toEntry = ({ id, filename, startTime, exists, fileSize }) => ({
  id,
  path: filename,
  ...splitPath(filename),
  startTime,
  isMissing: !exists,
  ...(exists && fileSize > 0 && { fileSize }),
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

// Only the earliest path per name and size matters. Remove resolved groups
// from subsequent queries so a popular name cannot crowd out the others.
async function searchOriginals(entries, isPrivate, duplicates, signal) {
  const pending = new Map(entries.map(entry => [duplicateKey(entry), entry]));
  let cursor;
  while (pending.size) {
    signal?.throwIfAborted();
    const wanted = [...pending.values()];
    const sizes = new Set(wanted.map(entry => entry.fileSize));
    // Firefox matches names case-insensitively. Page past other spellings
    // and sizes in bulk until we find each exact original or run out.
    const limit = cursor ? PAGE_SIZE * 2 + cursor.count : pending.size + 1;
    const matches = await completedDownloads(isPrivate, limit, {
      filenameRegex: duplicatePattern(wanted), exists: true,
      ...(sizes.size === 1 && { fileSize: sizes.values().next().value }),
      ...(cursor && { startedAfter: cursor.time }),
    }, true);
    // The history may have changed since. Remember nothing from an old answer.
    signal?.throwIfAborted();
    const fresh = cursor ? matches.filter(item =>
      item.startTime !== cursor.time || item.id > cursor.id,
    ) : matches;
    for (const entry of fresh.map(toEntry)) {
      if (entry.fileSize && pending.delete(duplicateKey(entry))) duplicates.learn(entry);
    }
    if (!fresh.length || matches.length < limit) break;
    cursor = after(cursor, fresh);
  }
}

// Searching the history by name is the slowest step, so lists show their rows
// first. Afterwards, duplicates.label() gives each entry its label.
export async function findOriginals(entries, { duplicates, signal }) {
  const isPrivate = browser.extension.inIncognitoContext;
  for (const id of duplicates.takeUnchecked()) {
    const [item] = await completedDownloads(isPrivate, 1, { id });
    signal?.throwIfAborted();
    duplicates.see(item?.id === id ? toEntry(item) : { id });
  }
  const unknown = duplicates.findUnknown(entries);
  for (let i = 0; i < unknown.length; i += PAGE_SIZE) {
    await searchOriginals(unknown.slice(i, i + PAGE_SIZE), isPrivate, duplicates, signal);
  }
}

async function describe(items, { isPrivate, duplicates, signal, isEntireHistory = false }) {
  const sites = items.map(getWebsiteName);
  const icons = isPrivate ? new Map() : await loadWebsites(sites);
  signal?.throwIfAborted(); // Remember nothing from an abandoned read.
  const entries = items.map((item, i) => ({
    ...toEntry(item),
    mayBeWebPage: mayBeWebPage(item.filename, item.mime),
    isDuplicate: false,
    isPrivate,
    website: sites[i],
    websiteIcon: icons.get(sites[i]) ?? "",
  }));
  entries.forEach(duplicates.see);
  if (isEntireHistory) {
    // Newest first, so the earliest copy of each file is stored last.
    entries.filter(({ fileSize }) => fileSize).forEach(duplicates.learn);
  }
  return entries.map(duplicates.label);
}

export async function listDownloads(maxRows = PAGE_SIZE, { signal, duplicates = createDuplicateIndex() } = {}) {
  const isPrivate = browser.extension.inIncognitoContext;
  const items = await completedDownloads(isPrivate, maxRows + 1);
  const entries = await describe(items.slice(0, maxRows), {
    isPrivate, duplicates, signal, isEntireHistory: items.length <= maxRows,
  });
  // The popup uses one extra result only to decide whether to offer See more.
  if (items.length > maxRows) entries.push(toEntry(items[maxRows]));
  return entries;
}

function searchPattern(query) {
  const variants = new Set([query.normalize("NFC"), query.normalize("NFD")]);
  const word = "(?:" + [...variants].map(escapePattern).join("|") + ")";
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

// What the search box can ask about a download that is not yet an entry.
const toCandidate = (item) => ({
  name: splitPath(item.filename).name, startTime: item.startTime, website: getWebsiteName(item),
});

export async function readDownloadPage({
  cursor = null, query = "", signal, duplicates = createDuplicateIndex(),
  isPrivate = browser.extension.inIncognitoContext,
} = {}) {
  const wanted = parseQuery(query);
  const isFiltered = !isEmptyQuery(wanted);
  const filters = wanted.name ? { filenameRegex: searchPattern(wanted.name) } : {};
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
    // A filenameRegex can also match a folder. Check the basename locally,
    // together with the filters that the browser cannot apply.
    const matches = isFiltered ? fresh.filter(item => matchesQuery(toCandidate(item), wanted)) : fresh;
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
  const isEntireHistory = firstPage && !next && !isFiltered;
  return { entries: await describe(items, { isPrivate, duplicates, signal, isEntireHistory }), next };
}

// Update a long, already loaded list without re-reading all its pages. The
// cursor stays at the same time/ID boundary, even when its row was erased.
export async function updateDownloads(entries, changes, { cursor, query, signal, duplicates }) {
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

  const fresh = filterEntries(await describe(items, { isPrivate, duplicates, signal }), query);
  const merged = entries.filter(entry => !changes.has(entry.id));
  if (fresh.length) {
    merged.push(...fresh);
    merged.sort(byNewest);
  }
  return { entries: merged, fresh };
}

// Reads one finished download, or returns null.
export async function readDownload(id, { duplicates = createDuplicateIndex() } = {}) {
  const isPrivate = browser.extension.inIncognitoContext;
  const [item] = await completedDownloads(isPrivate, 1, { id });
  if (item?.id !== id) return null;
  const [entry] = await describe([item], { isPrivate, duplicates });
  return entry;
}

// Finds the newest finished download saved at exactly this path, or returns null.
export async function findDownloadByPath(path, isPrivate) {
  // The browser ignores case, and may still list a file that we deleted.
  const items = await completedDownloads(isPrivate, PAGE_SIZE, {
    filenameRegex: "^" + escapePattern(path) + "$", exists: true,
  });
  const item = items.find(({ filename, exists }) => filename === path && exists);
  return item ? toEntry(item) : null;
}

export async function getLatestDownload(isPrivate = browser.extension.inIncognitoContext, before = null) {
  const filters = { exists: true, ...(before && { startedBefore: before.startTime }) };
  // Usually only one record is needed, after the one to skip. Firefox may still
  // list a file we deleted.
  for (let limit = before ? 2 : 1; ; limit *= 2) {
    const items = await completedDownloads(isPrivate, limit, filters);
    const item = items.find(item => item.exists && (!before || startedBefore(item, before)));
    if (item) return toEntry(item);
    if (items.length < limit) return null;
  }
}
