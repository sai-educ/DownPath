import { copyNewestPath } from "./lib/copy-newest.js";
import { hideIconOffer } from "./lib/settings.js";
import { COPY_LATEST_COMMAND } from "./lib/shortcut.js";
import { findMissingIcons, forgetAllWebsites, forgetWebsite, rememberWebsite } from "./lib/websites.js";

const BADGE_DURATION_MS = 2000;
const COPIED_BADGE = { text: "✓", color: "#0b5a6f" };
const NOT_COPIED_BADGE = { text: "!", color: "#8a4b00" };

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
async function announce(windowId, outcome) {
  try {
    await browser.runtime.sendMessage({ windowId, outcome });
  } catch {
    // No popup is open, so the badge is enough.
  }
}

browser.downloads.onCreated.addListener((download) =>
  rememberWebsite(download).catch(console.error),
);
browser.downloads.onErased.addListener((id) => forgetWebsite(id).catch(console.error));
browser.permissions.onRemoved.addListener(({ permissions }) => {
  if (permissions.includes("tabs")) {
    return Promise.all([forgetAllWebsites(), hideIconOffer()]).catch(console.error);
  }
});

browser.runtime.onMessage.addListener((message, sender) => {
  if (message.type === "find-icons" && !sender.tab?.incognito) {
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
  const { outcome } = await copyNewestPath(tab.incognito);
  const badge = outcome === "copied" ? COPIED_BADGE : NOT_COPIED_BADGE;
  await Promise.all([
    announce(tab.windowId, outcome),
    showBadge(tab.windowId, badge).catch(console.error),
  ]);
});
