import { copyNewestPath } from "../lib/copy-newest.js";
import { showNewestResult, startDownloadList } from "../lib/download-list.js";
import { hideIconOffer, isIconOfferHidden } from "../lib/settings.js";
import { describeShortcut, getShortcut, isMacOS } from "../lib/shortcut.js";
import { areWebsiteIconsOn, turnOnWebsiteIcons } from "../lib/websites.js";

const MAX_ROWS = 5;

const seeMore = document.getElementById("see-more");
const copyNewestButton = document.getElementById("copy-newest");
const iconOffer = document.getElementById("icon-offer");
const popupWindowId = browser.windows.getCurrent().then(({ id }) => id);

async function openAndClosePopup(open) {
  await open();
  window.close();
}

async function showShortcut() {
  const [shortcut, isMac] = await Promise.all([getShortcut(), isMacOS()]);
  document.getElementById("shortcut").textContent = describeShortcut(shortcut, isMac);
}

async function showIconOffer() {
  const [isOn, isHidden] = await Promise.all([areWebsiteIconsOn(), isIconOfferHidden()]);
  iconOffer.hidden = isOn || isHidden;
}

// The popup closes at once, because it would cover the browser's question.
document.getElementById("turn-on-icons").addEventListener("click", () => {
  turnOnWebsiteIcons().catch(console.error);
  window.close();
});
document.getElementById("hide-icon-offer").addEventListener("click", () => {
  iconOffer.hidden = true;
  hideIconOffer().catch(console.error);
});
seeMore.addEventListener("click", () =>
  openAndClosePopup(async () =>
    browser.tabs.create({
      windowId: await popupWindowId,
      url: browser.runtime.getURL("downloads/downloads.html"),
    }),
  ),
);
document.getElementById("settings").addEventListener("click", () =>
  openAndClosePopup(() => browser.runtime.openOptionsPage()),
);
const showResult = (result) => showNewestResult(copyNewestButton, result);

copyNewestButton.addEventListener("click", async () => showResult(await copyNewestPath()));
// The background script copies when you press the shortcut, then reports here.
browser.runtime.onMessage.addListener(({ windowId, outcome }) => {
  popupWindowId.then((id) => {
    if (id === windowId) {
      showResult({ outcome });
    }
  });
});

showShortcut();
showIconOffer();
startDownloadList({
  maxRows: MAX_ROWS,
  onRender: (matchCount, hasHidden) => {
    seeMore.hidden = !hasHidden && matchCount <= MAX_ROWS;
  },
});
