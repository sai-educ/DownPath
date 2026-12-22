import { copyNewestPath } from "./lib/copy-newest.js";
import { hideIconOffer } from "./lib/settings.js";
import { COPY_LATEST_COMMAND } from "./lib/shortcut.js";
import { forgetAllWebsites, forgetWebsite, rememberWebsite } from "./lib/websites.js";

const BADGE_DURATION_MS = 2000;
const COPIED_BADGE = { text: "✓", color: "#0b5a6f" };
const NOT_COPIED_BADGE = { text: "!", color: "#8a4b00" };

let badgeTimer;

async function showBadge({ text, color }) {
  await browser.action.setBadgeBackgroundColor({ color });
  await browser.action.setBadgeTextColor({ color: "#ffffff" });
  await browser.action.setBadgeText({ text });
  clearTimeout(badgeTimer);
  badgeTimer = setTimeout(() => browser.action.setBadgeText({ text: "" }), BADGE_DURATION_MS);
}

// Only this script copies, because two copies at once can fail. An open popup
// shows the result too.
async function announce(result) {
  try {
    await browser.runtime.sendMessage(result);
  } catch {
    // No popup is open, so the badge is enough.
  }
}

browser.downloads.onCreated.addListener((download) =>
  rememberWebsite(download).catch(console.error),
);
browser.downloads.onErased.addListener((id) => forgetWebsite(id).catch(console.error));
browser.permissions.onRemoved.addListener(() =>
  Promise.all([forgetAllWebsites(), hideIconOffer()]).catch(console.error),
);

browser.commands.onCommand.addListener(async (command) => {
  if (command !== COPY_LATEST_COMMAND) {
    return;
  }
  const result = await copyNewestPath();
  await Promise.all([
    announce(result),
    showBadge(result.outcome === "copied" ? COPIED_BADGE : NOT_COPIED_BADGE),
  ]);
});
