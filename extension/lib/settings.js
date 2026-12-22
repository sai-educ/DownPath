import { PATH_FORMATS } from "./paths.js";

// The first choice in each list is the default.
const VIEW_CHOICES = {
  width: ["standard", "wide", "extra-wide"],
  layout: ["comfortable", "compact"],
  showDates: [true, false],
  dragged: ["path", "file"],
};

const pickValid = (choices, value) => (choices.includes(value) ? value : choices[0]);

// Returns nothing when settings cannot be read, so the defaults apply.
async function load(key) {
  try {
    const values = await browser.storage.local.get(key);
    return Array.isArray(key) ? values : values[key];
  } catch (error) {
    console.error(error);
    return undefined;
  }
}

export async function loadPathFormat() {
  const format = await load("pathFormat");
  if (format === "quoted") {
    const { os } = await browser.runtime.getPlatformInfo();
    return os === "win" ? "powershell" : "posix";
  }
  return pickValid(PATH_FORMATS, format);
}

export const savePathFormat = (pathFormat) => browser.storage.local.set({ pathFormat });

export async function loadView() {
  const values = await load(["view", ...Object.keys(VIEW_CHOICES)]);
  return Object.fromEntries(Object.entries(VIEW_CHOICES).map(([key, choices]) => {
    // Old versions saved "file" implicitly. Require a fresh opt-in.
    const fallback = key === "dragged" ? undefined : values?.view?.[key];
    return [key, pickValid(choices, values?.[key] ?? fallback)];
  }));
}

// Independent keys let concurrent settings pages save without overwriting peers.
export async function saveView(changes) {
  await browser.storage.local.set(changes);
}

export const isIconOfferHidden = async () => (await load("isIconOfferHidden")) === true;

export const hideIconOffer = () => browser.storage.local.set({ isIconOfferHidden: true });
