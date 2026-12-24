import { PATH_FORMATS, TEMPLATE_PREFIX } from "./paths.js";
import { isTemplate, pickTemplates, toFormat } from "./templates.js";

// The first choice in each list is the default.
const VIEW_CHOICES = {
  width: ["standard", "wide", "extra-wide"],
  layout: ["comfortable", "compact"],
  showDates: [true, false],
  showProgress: [true, false],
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
  // Only an absent preference means first use. A failed read must never
  // downgrade a shell argument to unquoted clipboard text.
  const { pathFormat: format } = await browser.storage.local.get("pathFormat");
  if (format === undefined) return "plain";
  if (format === "quoted") {
    const { os } = await browser.runtime.getPlatformInfo();
    return os === "win" ? "powershell" : "posix";
  }
  if (PATH_FORMATS.includes(format)) return format;
  const templates = await loadTemplates();
  if (!templates.map(toFormat).includes(format)) throw new Error("Unknown saved path format");
  return format;
}

const isPathFormat = (format) => PATH_FORMATS.includes(format) ||
  (format.startsWith(TEMPLATE_PREFIX) && isTemplate(format.slice(TEMPLATE_PREFIX.length)));

export async function savePathFormat(pathFormat) {
  if (!isPathFormat(pathFormat)) throw new Error("Unknown path format");
  await browser.storage.local.set({ pathFormat });
}

export async function loadTemplates() {
  const { templates } = await browser.storage.local.get("templates");
  return pickTemplates(templates);
}

// Follows the format in use when only its own line was edited. Otherwise its
// removal leaves no usable format, so that nothing is copied in another one.
// Says whether the selected format was "kept", "edited" or "removed".
export async function saveTemplates(templates) {
  const [previous, { pathFormat }] = await Promise.all([loadTemplates(), browser.storage.local.get("pathFormat")]);
  const selected = previous.findIndex((template) => toFormat(template) === pathFormat);
  if (selected === -1 || templates.includes(previous[selected])) {
    await browser.storage.local.set({ templates });
    return { selection: "kept" };
  }
  const isEdited = templates.length === previous.length &&
    previous.every((template, i) => i === selected || template === templates[i]);
  if (!isEdited) {
    await browser.storage.local.set({ templates });
    return { selection: "removed" };
  }
  const template = templates[selected];
  await browser.storage.local.set({ templates, pathFormat: toFormat(template) });
  return { selection: "edited", template };
}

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
