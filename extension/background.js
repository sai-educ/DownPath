import { copyFinished } from "./lib/auto-copy.js";
import { copyNextPath } from "./lib/copy-steps.js";
import { startOmnibox } from "./lib/omnibox.js";
import {
  forgetDownload, forgetEarlier, getSessionId, isEarlierId, rememberDownloads, rememberExisting,
} from "./lib/remembered.js";
import { COPY_LATEST_COMMAND } from "./lib/shortcut.js";
import { forgetStop, hasStopped, rememberStop } from "./lib/stops.js";
import { startProgressIcon } from "./lib/toolbar-icon.js";
import { findMissingIcons, forgetAllWebsites, forgetWebsite, rememberWebsite } from "./lib/websites.js";

const BADGE_DURATION_MS = 2000;
const COPIED_COLOR = "#0b5a6f";
const COPIED_BADGE = { text: "✓", color: COPIED_COLOR };
const NOT_COPIED_BADGE = { text: "!", color: "#8a4b00" };
const DELETED_PREFIX = "deleted:";

// A view must acquire this token before reading downloads. Reject requests
// that were still in transit when an erasure or permission reset occurred.
let iconGeneration = crypto.randomUUID();
const badgeTimers = new Map();

async function showBadge(windowId, { text, color }) {
  await browser.action.setBadgeBackgroundColor({ windowId, color });
  await browser.action.setBadgeTextColor({ windowId, color: "#ffffff" });
  await browser.action.setBadgeText({ windowId, text });
  clearTimeout(badgeTimers.get(windowId));
  const timer = setTimeout(() => {
    badgeTimers.delete(windowId);
    // The window may have closed since the command ran.
    browser.action.setBadgeText({ windowId, text: "" }).catch(() => {});
  }, BADGE_DURATION_MS);
  badgeTimers.set(windowId, timer);
}

// Extension messages reach windows in both modes. Never broadcast a filename.
async function announce(windowId, result) {
  try {
    await browser.runtime.sendMessage({ windowId, ...result });
  } catch {
    // No popup is open, so the badge is enough.
  }
}

// Something happened with no window of its own, such as a download that
// finished. Show it in the window in front, unless that is of the other kind.
async function showInFront(isPrivate, badge) {
  const front = await browser.windows.getLastFocused();
  if (front.incognito === isPrivate) await showBadge(front.id, badge);
}

// Copies the path of a finished download and remembers it, where those are on.
async function finish(id) {
  const [download] = await browser.downloads.search({ id });
  if (download?.id !== id || download.state !== "complete") return;
  const [outcome] = await Promise.all([copyFinished(download), rememberDownloads([download])]);
  if (outcome === "off") return;
  await showInFront(download.incognito, outcome === "copied" ? COPIED_BADGE : NOT_COPIED_BADGE);
}

browser.downloads.onCreated.addListener((download) =>
  rememberWebsite(download).catch(console.error),
);
browser.downloads.onChanged.addListener((change) => {
  if (change.state?.current === "complete") return finish(change.id).catch(console.error);
  if (hasStopped(change)) return rememberStop(change.id).catch(console.error);
});
startProgressIcon();
browser.downloads.onErased.addListener((id) => {
  iconGeneration = crypto.randomUUID();
  return Promise.all([
    forgetWebsite(id), browser.storage.session.remove(DELETED_PREFIX + id), forgetStop(id), forgetDownload(id),
  ]).catch(console.error);
});
// A file that was deleted through DownPath has no path worth remembering.
browser.storage.session.onChanged.addListener((changes) => {
  const ids = Object.keys(changes)
    .filter((key) => key.startsWith(DELETED_PREFIX) && changes[key].newValue)
    .map((key) => Number(key.slice(DELETED_PREFIX.length)));
  return Promise.all(ids.map(forgetDownload)).catch(console.error);
});
// Remembering starts with the files of this session.
browser.storage.local.onChanged.addListener(({ rememberPaths }) => {
  if (rememberPaths?.newValue === true) return rememberExisting().catch(console.error);
});
// Download IDs start again with each session, so name this one.
getSessionId().catch(console.error);
if (browser.omnibox) {
  startOmnibox(({ isPrivate, outcome }) =>
    showInFront(isPrivate, outcome === "copied" ? COPIED_BADGE : NOT_COPIED_BADGE).catch(console.error));
}
browser.permissions.onRemoved.addListener(({ permissions }) => {
  if (permissions.includes("tabs")) {
    iconGeneration = crypto.randomUUID();
    return forgetAllWebsites().catch(console.error);
  }
});

browser.runtime.onMessage.addListener((message, sender) => {
  if (sender.tab?.incognito) return;
  if (message.type === "icon-generation") return Promise.resolve(iconGeneration);
  if (message.type === "find-icons" && message.token === iconGeneration) {
    return findMissingIcons(message.entries);
  }
  if (message.type === "forget-earlier" && isEarlierId(message.id)) return forgetEarlier(message.id);
});

browser.commands.onCommand.addListener(async (command, tab) => {
  // The shared background page's own browsing mode does not identify the caller.
  if (
    command !== COPY_LATEST_COMMAND ||
    typeof tab?.incognito !== "boolean" ||
    !Number.isInteger(tab.windowId)
  ) {
    return;
  }
  const result = await copyNextPath(tab.windowId, tab.incognito);
  if (!result) return;
  const { outcome, position } = result;
  // Show how far back the copied file is, unless it is the newest.
  const badge = outcome === "copied"
    ? { ...COPIED_BADGE, text: position === 1 ? COPIED_BADGE.text : String(position) }
    : NOT_COPIED_BADGE;
  await Promise.all([
    announce(tab.windowId, result),
    showBadge(tab.windowId, badge).catch(console.error),
  ]);
});
