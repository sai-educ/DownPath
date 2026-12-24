import { copyNextPath } from "./lib/copy-steps.js";
import { COPY_LATEST_COMMAND } from "./lib/shortcut.js";
import { startProgressIcon } from "./lib/toolbar-icon.js";
import { findMissingIcons, forgetAllWebsites, forgetWebsite, rememberWebsite } from "./lib/websites.js";

const BADGE_DURATION_MS = 2000;
const COPIED_COLOR = "#0b5a6f";
const NOT_COPIED_BADGE = { text: "!", color: "#8a4b00" };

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

browser.downloads.onCreated.addListener((download) =>
  rememberWebsite(download).catch(console.error),
);
startProgressIcon();
browser.downloads.onErased.addListener((id) => {
  iconGeneration = crypto.randomUUID();
  return Promise.all([
    forgetWebsite(id), browser.storage.session.remove("deleted:" + id),
  ]).catch(console.error);
});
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
    ? { text: position === 1 ? "✓" : String(position), color: COPIED_COLOR }
    : NOT_COPIED_BADGE;
  await Promise.all([
    announce(tab.windowId, result),
    showBadge(tab.windowId, badge).catch(console.error),
  ]);
});
