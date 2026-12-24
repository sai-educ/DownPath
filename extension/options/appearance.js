import { loadView, saveView } from "../lib/settings.js";
import { areWebsiteIconsOn, turnOffWebsiteIcons, turnOnWebsiteIcons } from "../lib/websites.js";
import { showMessage, showSaved } from "./messages.js";

const width = document.getElementById("width");
const layout = document.getElementById("layout");
const showDates = document.getElementById("show-dates");
const showProgress = document.getElementById("show-progress");
const appearanceMessage = document.getElementById("appearance-message");
const dragged = document.getElementById("dragged");
const dragMessage = document.getElementById("drag-message");
const icons = document.getElementById("site-icons");
const iconsMessage = document.getElementById("icons-message");

async function save(changes, message) {
  try {
    await saveView(changes);
    showSaved(message, "Saved");
  } catch (error) {
    console.error(error);
    showMessage(message, "Could not save this setting. Try again.");
  }
}

function saveAppearance({ target }) {
  const switches = new Map([[showDates, "showDates"], [showProgress, "showProgress"]]);
  const change = switches.has(target) ? { [switches.get(target)]: target.checked } : { [target.id]: target.value };
  return save(change, appearanceMessage);
}

const saveDragged = () => save({ dragged: dragged.value }, dragMessage);

function showIconResult(wasChecked, isOn) {
  if (wasChecked !== isOn) {
    showMessage(iconsMessage, "Nothing changed, because access to tabs was not allowed.");
    return;
  }
  showSaved(iconsMessage, "Saved");
}

async function toggleIcons() {
  const wasChecked = icons.checked;
  try {
    await (wasChecked ? turnOnWebsiteIcons() : turnOffWebsiteIcons());
    icons.checked = await areWebsiteIconsOn();
    showIconResult(wasChecked, icons.checked);
  } catch (error) {
    console.error(error);
    icons.checked = !wasChecked;
    showMessage(
      iconsMessage,
      "Your browser could not ask for access to tabs. Reload DownPath or restart your browser, then try again.",
    );
  }
}

async function showIconSetting() {
  icons.checked = await areWebsiteIconsOn();
}

const view = await loadView();
width.value = view.width;
layout.value = view.layout;
showDates.checked = view.showDates;
showProgress.checked = view.showProgress;
dragged.value = view.dragged;
await showIconSetting();

for (const control of [width, layout, showDates, showProgress]) {
  control.addEventListener("change", saveAppearance);
}
dragged.addEventListener("change", saveDragged);
icons.addEventListener("change", toggleIcons);
// The browser has its own switch for this, under "Permissions and data".
browser.permissions.onAdded.addListener(showIconSetting);
browser.permissions.onRemoved.addListener(showIconSetting);
