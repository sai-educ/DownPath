// Paths from earlier browser sessions. The browser shows an extension only the
// downloads made since it opened, so DownPath keeps its own short list of
// paths when someone turns that on. Private downloads never enter it.
import { splitPath } from "./paths.js";
import { loadBehavior } from "./settings.js";
import { getWebsiteName } from "./websites.js";

const KEY = "remembered";
const SESSION_KEY = "sessionId";
const ENTRY_PREFIX = "earlier:";
export const MAX_REMEMBERED = 100;

// Download IDs start again with each browser session, so each needs its session.
// Only the background page makes this name. The lists only read it.
export async function getSessionId() {
  const stored = (await browser.storage.session.get(SESSION_KEY))[SESSION_KEY];
  if (typeof stored === "string" && stored) return stored;
  const id = crypto.randomUUID();
  await browser.storage.session.set({ [SESSION_KEY]: id });
  return id;
}

const isItem = (item) => typeof item?.session === "string" && Number.isInteger(item.id) &&
  typeof item.path === "string" && item.path !== "" &&
  typeof item.startTime === "string" && !Number.isNaN(Date.parse(item.startTime));

// Keeps only valid paths, because stored values can come from another version.
export const pickRemembered = (values) =>
  Array.isArray(values) ? values.filter(isItem).slice(0, MAX_REMEMBERED) : [];

const toItem = (download, session) => ({
  session,
  id: download.id,
  path: download.filename,
  startTime: download.startTime,
  ...(download.fileSize > 0 && { fileSize: download.fileSize }),
  website: getWebsiteName(download),
});

const isSame = (a, b) => a.session === b.session && a.id === b.id;

// Newest first. The oldest paths make room for new ones.
export function addRemembered(list, item) {
  const others = list.filter((other) => !isSame(other, item));
  return [item, ...others]
    .sort((a, b) => Date.parse(b.startTime) - Date.parse(a.startTime))
    .slice(0, MAX_REMEMBERED);
}

const keyOf = ({ session, id }) => ENTRY_PREFIX + session + ":" + id;

// A row for the list. Without a download behind it, it can only be copied.
const toEntry = (item) => ({
  id: keyOf(item),
  path: item.path,
  ...splitPath(item.path),
  startTime: item.startTime,
  ...(item.fileSize > 0 && { fileSize: item.fileSize }),
  website: typeof item.website === "string" ? item.website : "",
  websiteIcon: "",
  mayBeWebPage: false,
  isDuplicate: false,
  isMissing: false,
  isPrivate: false,
  isEarlier: true,
});

// One change at a time, because each reads the list before it writes.
let writes = Promise.resolve();

function update(change) {
  const result = writes.then(async () => {
    const { rememberPaths } = await loadBehavior();
    if (!rememberPaths) return;
    const list = pickRemembered((await browser.storage.local.get(KEY))[KEY]);
    const next = change(list);
    if (next.length !== list.length || next.some((item, i) => item !== list[i])) {
      await browser.storage.local.set({ [KEY]: next });
    }
  });
  writes = result.catch(() => {});
  return result;
}

const isWorthKeeping = ({ incognito, state, exists, filename }) =>
  incognito === false && state === "complete" && exists && Boolean(filename);

// Takes downloads as the browser describes them.
export async function rememberDownloads(downloads) {
  const kept = downloads.filter(isWorthKeeping);
  if (!kept.length) return;
  const session = await getSessionId();
  await update((list) => kept.reduce((all, download) => addRemembered(all, toItem(download, session)), list));
}

// The downloads of this session, for when remembering is turned on late.
export async function rememberExisting() {
  const downloads = await browser.downloads.search({
    state: "complete", exists: true, orderBy: ["incognito", "-startTime"], limit: MAX_REMEMBERED,
  });
  await rememberDownloads(downloads);
}

// A download of this session was erased, or its file was deleted.
export async function forgetDownload(id) {
  const session = await getSessionId();
  await update((list) => list.filter((item) => !isSame(item, { session, id })));
}

// Takes the ID of a row from an earlier session.
export const forgetEarlier = (entryId) => update((list) => list.filter((item) => keyOf(item) !== entryId));

export const isEarlierId = (id) => typeof id === "string" && id.startsWith(ENTRY_PREFIX);

// Turning this off also deletes every remembered path.
export async function setRememberPaths(isOn) {
  await browser.storage.local.set({ rememberPaths: isOn });
  if (!isOn) await browser.storage.local.remove(KEY);
}

// Empties the list and leaves remembering on.
export const forgetRemembered = () => browser.storage.local.remove(KEY);

export async function countRemembered() {
  return pickRemembered((await browser.storage.local.get(KEY))[KEY]).length;
}

// The paths that the list above cannot show, newest first.
export async function loadEarlier() {
  const [{ rememberPaths }, stored, session] = await Promise.all([
    loadBehavior(), browser.storage.local.get(KEY), browser.storage.session.get(SESSION_KEY),
  ]);
  if (!rememberPaths) return [];
  return pickRemembered(stored[KEY]).filter((item) => item.session !== session[SESSION_KEY]).map(toEntry);
}

export const REMEMBERED_KEYS = [KEY, "rememberPaths"];
