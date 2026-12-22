// Website icons need access to tabs, so people turn them on in the settings.
const TABS_PERMISSION = { permissions: ["tabs"] };

// Browsers allow about 10 MB for all icons together, so larger ones are redrawn.
const MAX_ICON_LENGTH = 64 * 1024;
const REDRAWN_ICON_SIZE_PX = 64;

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
const isUsableIcon = (icon = "") => icon.startsWith("data:image/");

async function shrinkIcon(icon) {
  if (icon.length <= MAX_ICON_LENGTH) {
    return icon;
  }
  try {
    const image = new Image();
    image.src = icon;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = REDRAWN_ICON_SIZE_PX;
    canvas.height = REDRAWN_ICON_SIZE_PX;
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL();
  } catch (error) {
    console.error(error);
    return "";
  }
}

const isPartOf = (name, website) => name.endsWith(`.${website}`);

// Looks at every open tab, because some have no icon of their own. A PDF tab,
// for example, shows the browser's PDF symbol.
async function readOpenIcons() {
  const tabs = await browser.tabs.query({});
  return tabs
    .filter((tab) => !tab.incognito && isUsableIcon(tab.favIconUrl))
    .map((tab) => ({ name: toWebsiteName(tab.url), icon: tab.favIconUrl }));
}

function pickIcon(website, openIcons) {
  const match =
    openIcons.find(({ name }) => name === website) ??
    openIcons.find(({ name }) => isPartOf(name, website) || isPartOf(website, name));
  return match?.icon ?? "";
}

// Session storage is kept in memory and is empty again after a restart.
export async function rememberWebsite(download) {
  // Mozilla's rules do not allow storing anything about private windows.
  if (download.incognito || !(await areWebsiteIconsOn())) {
    return;
  }
  const tab = await findSourceTab(download);
  const name = toWebsiteName(tab?.url);
  if (name && !tab.incognito) {
    const icon = isUsableIcon(tab.favIconUrl)
      ? tab.favIconUrl
      : pickIcon(name, await readOpenIcons());
    await browser.storage.session.set({ [download.id]: { name, icon: await shrinkIcon(icon) } });
  }
}

// Fills in earlier files, such as those from before website icons were turned on.
export async function findMissingIcons(entries) {
  const missing = entries.filter(
    ({ website, websiteIcon, isPrivate }) => website && !websiteIcon && !isPrivate,
  );
  if (missing.length === 0 || !(await areWebsiteIconsOn())) {
    return;
  }
  const openIcons = await readOpenIcons();
  const websites = [...new Set(missing.map(({ website }) => website))];
  const icons = new Map(
    await Promise.all(
      websites.map(async (name) => [name, await shrinkIcon(pickIcon(name, openIcons))]),
    ),
  );
  const found = missing.filter(({ website }) => icons.get(website));
  if (found.length > 0) {
    await browser.storage.session.set(
      Object.fromEntries(
        found.map(({ id, website }) => [id, { name: website, icon: icons.get(website) }]),
      ),
    );
  }
}

export const loadWebsites = () => browser.storage.session.get();

export const forgetWebsite = (id) => browser.storage.session.remove(String(id));

export const forgetAllWebsites = () => browser.storage.session.clear();
