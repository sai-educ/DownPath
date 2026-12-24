import { startDownloadList } from "../lib/download-list.js";
import { loadView, saveView } from "../lib/settings.js";
import { areWebsiteIconsOn, turnOffWebsiteIcons, turnOnWebsiteIcons } from "../lib/websites.js";

const downloads = document.getElementById("downloads");
const settings = document.getElementById("settings");
const panel = document.getElementById("preferences");
const feedback = document.getElementById("settings-message");
const format = document.getElementById("format");
const width = document.getElementById("width");
const layout = document.getElementById("layout");
const dates = document.getElementById("show-dates");
const progress = document.getElementById("show-progress");
const icons = document.getElementById("site-icons");
const popupWindowId = browser.windows.getCurrent().then(({ id }) => id);

document.getElementById("see-more").addEventListener("click", async () => {
  await browser.tabs.create({
    windowId: await popupWindowId,
    url: browser.runtime.getURL("downloads/downloads.html"),
  });
  window.close();
});

async function readPreferences() {
  const [view, showIcons] = await Promise.all([loadView(), areWebsiteIconsOn()]);
  width.value = view.width;
  layout.value = view.layout;
  dates.checked = view.showDates;
  progress.checked = view.showProgress;
  icons.checked = showIcons;
}

function showPreferences(open) {
  panel.hidden = !open;
  downloads.hidden = open;
  settings.setAttribute("aria-expanded", String(open));
  if (open) {
    format.focus({ preventScroll: true });
  } else {
    settings.focus({ preventScroll: true });
  }
}

settings.addEventListener("click", () => showPreferences(panel.hidden));
// Settings that need more room than the popup has.
document.getElementById("more-settings").addEventListener("click", async () => {
  await browser.runtime.openOptionsPage();
  window.close();
});
document.getElementById("done").addEventListener("click", () => showPreferences(false));
document.addEventListener("keydown", event => {
  if (panel.hidden || event.key !== "Escape" || event.defaultPrevented) return;
  event.preventDefault();
  showPreferences(false);
});

panel.addEventListener("change", async ({ target }) => {
  if (target === format) return; // The list saves and uses this one.
  feedback.textContent = "";
  try {
    if (target === icons) {
      if (icons.checked) {
        // The popup would cover Firefox's permission prompt.
        turnOnWebsiteIcons().catch(console.error);
        window.close();
        return;
      }
      await turnOffWebsiteIcons();
      icons.checked = await areWebsiteIconsOn();
    } else {
      const switches = new Map([[dates, "showDates"], [progress, "showProgress"]]);
      await saveView(switches.has(target) ? { [switches.get(target)]: target.checked } : { [target.id]: target.value });
    }
  } catch {
    feedback.textContent = "Could not save this setting. Try again.";
    await readPreferences().catch(console.error);
  }
});

// The keyboard shortcut runs in the background even while the popup is open.
function describeCopy(outcome, position) {
  const file = position === 1 ? "the newest download" : `download ${position}, counting from the newest`;
  return `${outcome === "copied" ? "Copied" : "Could not copy"} the path of ${file}.`;
}

browser.runtime.onMessage.addListener(({ windowId, outcome, position }) => {
  if (!outcome) return;
  popupWindowId.then(id => {
    if (windowId !== id) return;
    document.getElementById("status").textContent = describeCopy(outcome, position);
  });
});

readPreferences().catch(() => { feedback.textContent = "Could not load settings."; });
startDownloadList({ maxRows: 5 });
