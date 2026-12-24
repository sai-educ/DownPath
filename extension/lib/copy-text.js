// Turns downloads into the text to copy, in the format that applies to each.
import { formatPath, hasHiddenControls, isShellFormat, usesSource } from "./paths.js";
import { formatBytes } from "./progress.js";
import { chooseFormat } from "./type-formats.js";

// A longer link is usually a file's contents and not an address.
const MAX_SOURCE_LENGTH = 2048;

const isShareableLink = (url) => typeof url === "string" && /^https?:\/\//i.test(url) &&
  url.length <= MAX_SOURCE_LENGTH && !hasHiddenControls(url);

// What is known without asking the browser. Dragging cannot wait for more.
export const getKnownDetails = ({ fileSize }) => (fileSize > 0 ? { size: formatBytes(fileSize) } : {});

// Looks up the download link only when the format uses it. A link can contain
// private tokens, so it stays out of every list.
export async function readDetails(entry, format, isPrivate) {
  const details = getKnownDetails(entry);
  if (!usesSource(format) || !Number.isInteger(entry.id)) return details;
  const [item] = await browser.downloads.search({ id: entry.id });
  const isSameFile = item?.id === entry.id && item.incognito === isPrivate && item.filename === entry.path;
  return isSameFile && isShareableLink(item.url) ? { ...details, source: item.url } : details;
}

const chooseFor = ({ name }, { pathFormat, rules }) => chooseFormat(name, pathFormat, rules);

// Shell arguments share one line, ready for a command. Anything else gets a
// line for each file.
const join = (texts, formats) => texts.join(formats.every(isShellFormat) ? " " : "\n");

// The settings are the saved format, the rules for file types and the browsing
// mode. Several files become one text.
export async function formatEntries(entries, settings) {
  const formats = entries.map((entry) => chooseFor(entry, settings));
  const texts = await Promise.all(entries.map(async (entry, i) =>
    formatPath(entry.path, formats[i], await readDetails(entry, formats[i], settings.isPrivate))));
  return join(texts, formats);
}

export const formatEntry = (entry, settings) => formatEntries([entry], settings);

// The same, with only what is known at once.
export function formatKnownEntries(entries, settings) {
  const formats = entries.map((entry) => chooseFor(entry, settings));
  return join(entries.map((entry, i) => formatPath(entry.path, formats[i], getKnownDetails(entry))), formats);
}

// Gives the text at once where nothing has to be asked first, so that copying
// stays inside the click that asked for it. Otherwise gives a promise.
export function formatEntriesNow(entries, settings) {
  const needsLink = entries.some((entry) => usesSource(chooseFor(entry, settings)));
  return needsLink ? formatEntries(entries, settings) : formatKnownEntries(entries, settings);
}
