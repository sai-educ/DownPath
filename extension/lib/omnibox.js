// Finds downloads from the address bar. Type "dp", a space and part of a file
// name, then choose a file to copy its path.
import { formatEntry } from "./copy-text.js";
import { findDownloadByPath, readDownloadPage } from "./downloads.js";
import { loadCopyFormats } from "./settings.js";

const MAX_SUGGESTIONS = 6;
const HELP = "Type part of a file name, then press Enter to copy the path of that download";

// The address bar belongs to the window in front, which is regular or private.
async function isFrontPrivate() {
  const { incognito } = await browser.windows.getLastFocused();
  return incognito;
}

async function findDownloads(text, isPrivate) {
  const { entries } = await readDownloadPage({ query: text, isPrivate });
  return entries.filter(({ isMissing }) => !isMissing).slice(0, MAX_SUGGESTIONS);
}

const toSuggestion = ({ path, name, folder }) => ({ content: path, description: `${name} — ${folder}` });

const isPath = (text) => text.startsWith("/") || /^(?:[a-z]:\\|\\\\)/i.test(text);

// Choosing a suggestion enters its path. Pressing Enter on what was typed
// takes the newest download that matches.
async function findEntry(text, isPrivate) {
  if (isPath(text)) return findDownloadByPath(text, isPrivate);
  const [entry] = await findDownloads(text, isPrivate);
  return entry ?? null;
}

// Resolves to the browsing mode, and to "copied", "empty", "format-unavailable",
// "unsafe" or "failed".
export async function copyFromAddressBar(text) {
  let isPrivate;
  try {
    isPrivate = await isFrontPrivate();
    const [entry, formats] = await Promise.all([
      findEntry(text.trim(), isPrivate), loadCopyFormats().catch(() => null),
    ]);
    if (!formats) return { isPrivate, outcome: "format-unavailable" };
    if (!entry) return { isPrivate, outcome: "empty" };
    await navigator.clipboard.writeText(await formatEntry(entry, { ...formats, isPrivate }));
    return { isPrivate, outcome: "copied" };
  } catch (error) {
    if (error instanceof RangeError) return { isPrivate, outcome: "unsafe" };
    console.error(error);
    return { isPrivate, outcome: "failed" };
  }
}

// showResult tells the person what happened, because nothing else on the
// screen changes.
export function startOmnibox(showResult) {
  let latest = 0;
  browser.omnibox.setDefaultSuggestion({ description: HELP });
  browser.omnibox.onInputChanged.addListener(async (text, suggest) => {
    const request = ++latest;
    try {
      const entries = await findDownloads(text, await isFrontPrivate());
      // An answer to earlier typing must not replace a newer one.
      if (request === latest) suggest(entries.map(toSuggestion));
    } catch (error) {
      console.error(error);
    }
  });
  browser.omnibox.onInputEntered.addListener(async (text) => {
    latest++;
    await showResult(await copyFromAddressBar(text));
  });
}
