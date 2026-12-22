// Website icons need access to tabs, so people turn them on in the settings.
const TABS_PERMISSION = { permissions: ["tabs"] };

// Browsers allow about 10 MB for all icons together.
const MAX_ICON_LENGTH = 64 * 1024;

export const areWebsiteIconsOn = () => browser.permissions.contains(TABS_PERMISSION);

// Must run directly from a click, or the browser will not ask.
export const turnOnWebsiteIcons = () => browser.permissions.request(TABS_PERMISSION);

export const turnOffWebsiteIcons = () => browser.permissions.remove(TABS_PERMISSION);

const WEB_PAGE_FILE = /\.x?html?$/i;

const getOrigin = (tab) => URL.parse(tab?.url)?.origin;

// Turns "https://www.example.com/page" into "example.com". Other kinds of
// addresses, such as those of extensions, have no website name.
function toWebsiteName(address) {
  const origin = URL.parse(address)?.origin ?? "";
  return origin.startsWith("http") ? new URL(origin).hostname.replace(/^www\./, "") : "";
}

// The website, as far as the download itself says. A saved web page is its own
// source. Other files come from the page that linked to them.
export function getWebsiteName({ filename, url, referrer }) {
  return toWebsiteName(WEB_PAGE_FILE.test(filename) ? url : referrer || url);
}

// Finds the tab a file came from, or nothing when that is not clear.
async function findSourceTab({ url, referrer }) {
  const [activeTab] = await browser.tabs.query({ active: true, lastFocusedWindow: true });
  const { origin } = new URL(referrer || url);
  const isSavedPage = activeTab?.url === url;
  // Files saved by another extension have no website address.
  const isFromExtension = !origin.startsWith("http");

  if (isSavedPage || isFromExtension || getOrigin(activeTab) === origin) {
    return activeTab;
  }
  const tabs = await browser.tabs.query({});
  return tabs.find((tab) => getOrigin(tab) === origin);
}

// Only embedded images: showing any other address would use the network.
const isUsableIcon = (icon = "") =>
  icon.startsWith("data:image/") && icon.length <= MAX_ICON_LENGTH;

// Session storage is kept in memory and is empty again after a restart.
export async function rememberWebsite(download) {
  // Mozilla's rules do not allow storing anything about private windows.
  if (download.incognito || !(await areWebsiteIconsOn())) {
    return;
  }
  const tab = await findSourceTab(download);
  const name = toWebsiteName(tab?.url);
  if (name && !tab.incognito) {
    const icon = isUsableIcon(tab.favIconUrl) ? tab.favIconUrl : "";
    await browser.storage.session.set({ [download.id]: { name, icon } });
  }
}

export const loadWebsites = () => browser.storage.session.get();

export const forgetWebsite = (id) => browser.storage.session.remove(String(id));

export const forgetAllWebsites = () => browser.storage.session.clear();
