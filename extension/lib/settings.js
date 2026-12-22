import { PATH_FORMATS } from "./paths.js";

// The first choice in each list is the default.
const VIEW_CHOICES = {
  width: ["standard", "wide", "extra-wide"],
  layout: ["comfortable", "compact"],
  showDates: [true, false],
  dragged: ["file", "path"],
};

const pickValid = (choices, value) => (choices.includes(value) ? value : choices[0]);

// Returns nothing when settings cannot be read, so the defaults apply.
async function load(key) {
  try {
    return (await browser.storage.local.get(key))[key];
  } catch (error) {
    console.error(error);
    return undefined;
  }
}

export const loadPathFormat = async () => pickValid(PATH_FORMATS, await load("pathFormat"));

export const savePathFormat = (pathFormat) => browser.storage.local.set({ pathFormat });

export async function loadView() {
  const view = await load("view");
  return Object.fromEntries(
    Object.entries(VIEW_CHOICES).map(([key, choices]) => [key, pickValid(choices, view?.[key])]),
  );
}

export async function saveView(changes) {
  await browser.storage.local.set({ view: { ...(await loadView()), ...changes } });
}

export const isIconOfferHidden = async () => (await load("isIconOfferHidden")) === true;

export const hideIconOffer = () => browser.storage.local.set({ isIconOfferHidden: true });
