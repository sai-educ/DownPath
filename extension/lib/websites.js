// Website icons need access to tabs, so people turn them on in the settings.
const TABS_PERMISSION = { permissions: ["tabs"] };

// At most 3 MiB of encoded image characters, plus bounded reference metadata.
const MAX_ICON_LENGTH = 48 * 1024;
const MAX_SITES = 64;
const MAX_REFERENCES = 2048;
const REDRAWN_ICON_SIZE_PX = 64;

export const areWebsiteIconsOn = () => browser.permissions.contains(TABS_PERMISSION);

// Must run directly from a click, or the browser will not ask.
export const turnOnWebsiteIcons = () => browser.permissions.request(TABS_PERMISSION);

export const turnOffWebsiteIcons = () => browser.permissions.remove(TABS_PERMISSION);

const WEB_PAGE_FILE = /\.x?html?$/i;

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

// Only embedded images: showing any other address would use the network.
export const isUsableIcon = (icon) =>
  typeof icon === "string" && icon.length <= 512 * 1024 && icon.startsWith("data:image/");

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

// Only the background page writes to this cache. Serialize read/modify/write
// operations, but never make a permission reset wait for image decoding.
let writes = Promise.resolve();
let generation = 0;

function enqueue(write) {
  const result = writes.then(write);
  writes = result.catch(() => {});
  return result;
}

const iconKey = (website) => "icon:" + website;

async function updateIndex(change, icons = new Map(), token = generation) {
  return enqueue(async () => {
    if (token !== generation) return;
    const storage = browser.storage.session;
    const { references = [] } = await storage.get("references");
    const refs = new Map(references);
    if (change(refs) === false) return;
    const keep = new Set();
    const next = [];
    // Newest references win. Bound both the metadata and the image payload.
    for (const [id, site] of [...refs].reverse()) {
      if (keep.size === MAX_SITES && !keep.has(site)) continue;
      keep.add(site);
      next.push([id, site]);
      if (next.length === MAX_REFERENCES) break;
    }
    const obsolete = new Set(references.map(([, site]) => site));
    for (const site of keep) obsolete.delete(site);
    if (obsolete.size) await storage.remove([...obsolete].map(iconKey));
    if (token !== generation || !(await areWebsiteIconsOn())) return;
    const changes = { references: next.reverse() };
    for (const [site, icon] of icons) {
      if (keep.has(site)) changes[iconKey(site)] = icon;
    }
    if (token === generation) await storage.set(changes);
  });
}

export async function rememberWebsite(download) {
  if (download.incognito) return;
  // Never assign an unrelated active tab to a download with no known source.
  const website = getWebsiteName(download);
  await findMissingIcons([{ id: download.id, website }]);
}

// One scan per burst, including simultaneous requests from multiple views.
// Keep each batch cancellable until its serialized cache write has completed.
const activeBatches = new Set();
let pending;
const BATCH_DELAY_MS = 20;

export async function findMissingIcons(entries) {
  const missing = entries.filter(
    ({ website, websiteIcon, isPrivate }) => website && !websiteIcon && !isPrivate,
  );
  if (!missing.length) return;
  if (!pending) {
    const batch = { entries: new Map(), token: generation };
    activeBatches.add(batch);
    pending = batch;
    batch.done = new Promise((resolve) => setTimeout(resolve, BATCH_DELAY_MS))
      .then(() => {
        if (pending === batch) pending = undefined;
        return fillBatch(batch);
      })
      .finally(() => activeBatches.delete(batch));
  }
  for (const { id, website } of missing) {
    if (pending.entries.size >= MAX_REFERENCES) break;
    pending.entries.set(id, website);
  }
  return pending.done;
}

async function fillBatch({ entries, token }) {
  if (!entries.size || token !== generation || !(await areWebsiteIconsOn())) return;
  const tabs = await browser.tabs.query({});
  const available = new Map();
  for (const tab of tabs) {
    if (tab.incognito || !isUsableIcon(tab.favIconUrl)) continue;
    const site = toWebsiteName(tab.url);
    if (site && (tab.active || !available.has(site))) available.set(site, tab.favIconUrl);
  }

  const icons = new Map();
  for (const website of new Set(entries.values())) {
    if (token !== generation) return;
    const source = available.get(website);
    if (!source) continue;
    const icon = await shrinkIcon(source);
    if (icon && icon.length <= MAX_ICON_LENGTH) icons.set(website, icon);
    if (icons.size === MAX_SITES) break;
  }
  if (!icons.size) return;
  await updateIndex((refs) => {
    for (const [id, website] of [...entries].reverse()) {
      if (icons.has(website)) refs.set(id, website);
    }
  }, icons, token);
}

export async function loadWebsites(websites) {
  const sites = [...new Set(websites.filter(Boolean))];
  try {
    if (!sites.length || !(await areWebsiteIconsOn())) return new Map();
    const stored = await browser.storage.session.get(sites.map(iconKey));
    if (!(await areWebsiteIconsOn())) return new Map();
    return new Map(sites.map((site) => {
      const icon = stored[iconKey(site)];
      return [site, isUsableIcon(icon) ? icon : ""];
    }));
  } catch {
    // Losing optional icons must never prevent copying a path.
    return new Map();
  }
}

export function forgetWebsite(id) {
  for (const batch of activeBatches) batch.entries.delete(id);
  return updateIndex((refs) => refs.delete(id));
}

export function forgetAllWebsites() {
  generation++;
  pending = undefined;
  for (const batch of activeBatches) batch.entries.clear();
  return enqueue(async () => {
    const storage = browser.storage.session;
    const keys = Object.keys(await storage.get(null));
    await storage.remove(keys.filter(key => key === "references" || key.startsWith("icon:")));
  });
}
