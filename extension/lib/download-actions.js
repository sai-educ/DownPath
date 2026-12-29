import { getKnownDetails, readDetails } from "./copy-text.js";
import { MissingDetailError, TEMPLATE_PREFIX, formatPath, hasDrive, isWindowsPath, toMarkdownLink, usesSource } from "./paths.js";
import { toFormat } from "./templates.js";

export const UNSAFE_PATH = "Cannot safely quote this path. Check the name or choose a file URL.";
export const MISSING_DETAIL = "This format needs the file’s size or download link, which DownPath does not have for this file.";
export const EARLIER_FILE = "DownPath can only copy this path, because the file is from an earlier browser session. Open it from your file manager.";
const CONFIRMATION_DURATION_MS = 1800;

// Says why a format could not be used for a path.
export const explainFormatError = (error) => (error instanceof MissingDetailError ? MISSING_DETAIL : UNSAFE_PATH);

// Keep open() in the user gesture. Firefox rejects calls made after an await.
export async function openFile(entry, message) {
  if (entry.isEarlier) {
    message.textContent = EARLIER_FILE;
    return;
  }
  if (entry.isMissing) {
    message.textContent = "This file was moved or deleted.";
    return;
  }
  try {
    await browser.downloads.open(entry.id);
  } catch {
    message.textContent = "Could not open this file. Check that it still exists.";
  }
}

function confirm(message, text) {
  message.textContent = text;
  setTimeout(() => {
    if (message.textContent === text) message.textContent = "";
  }, CONFIRMATION_DURATION_MS);
}

async function copyLink(entry, message) {
  // Look up the original URL only on demand. It can contain private tokens
  // or the entire contents of a data URL.
  const [item] = await browser.downloads.search({ id: entry.id });
  if (!item?.url || item.id !== entry.id || item.incognito !== entry.isPrivate) {
    message.textContent = "No download link is available for this file.";
    return;
  }
  await navigator.clipboard.writeText(item.url);
  confirm(message, "Download link copied.");
}

// Build each text only when it is chosen, because a path can be unsafe in one
// format and fine in the others. The folder path uses the saved format, unless it
// is a custom one, because those describe a file.
export function getCopyChoices(entry, pathFormat, templates = []) {
  const { path, name, folder } = entry;
  // Only a download link needs a question to the browser first.
  const inFormat = (label, format) => ({
    label,
    getText: usesSource(format)
      ? async () => formatPath(path, format, await readDetails(entry, format, entry.isPrivate))
      : () => formatPath(path, format, getKnownDetails(entry)),
  });
  const folderFormat = pathFormat.startsWith(TEMPLATE_PREFIX) ? "plain" : pathFormat;
  return [
    { label: "File Name", getText: () => name },
    { label: "Folder Path", getText: () => formatPath(folder, folderFormat), disabled: !pathFormat },
    { label: "Markdown Link", getText: () => toMarkdownLink(path) },
    { ...inFormat("Plain Path", "plain"), isSeparated: true },
    inFormat("Home-Relative Path", "home"),
    inFormat("POSIX Shell", "posix"),
    inFormat("PowerShell", "powershell"),
    ...(isWindowsPath(path) ? [inFormat("Command Prompt", "cmd")] : []),
    ...(hasDrive(path) ? [inFormat("WSL Shell", "wsl"), inFormat("Git Bash", "gitbash")] : []),
    inFormat("File URL", "url"),
    ...templates.map((template, i) => ({ ...inFormat(template, toFormat(template)), isSeparated: i === 0 })),
  ];
}

async function copyChoice({ label, getText }, message) {
  let text;
  try {
    text = await getText();
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    message.textContent = explainFormatError(error);
    return;
  }
  await navigator.clipboard.writeText(text);
  confirm(message, `Copied: ${label}.`);
}

function dialogFor(row, label) {
  const dialog = document.createElement("dialog");
  dialog.className = "download-actions";
  dialog.setAttribute("aria-label", label);
  dialog.addEventListener("click", event => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener("contextmenu", event => event.preventDefault());
  // A live update can replace the selected row while its menu is open.
  const observer = new MutationObserver(() => {
    if (!row.isConnected) dialog.close();
  });
  observer.observe(row.parentElement, { childList: true });
  dialog.addEventListener("close", () => {
    observer.disconnect();
    dialog.remove();
  });
  document.body.append(dialog);
  return dialog;
}

function addButton(dialog, label, action, message) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.addEventListener("click", async () => {
    dialog.close();
    try {
      await action?.();
    } catch {
      message.textContent = `Could not complete “${label}”. Try again.`;
    }
  });
  dialog.append(button);
  return button;
}

function explainAlwaysOpen(row, entry) {
  const dialog = dialogFor(row, "Always Open Similar Files");
  const text = document.createElement("p");
  text.append("In your browser’s Downloads panel, right-click ");
  const name = document.createElement("bdi");
  name.textContent = entry.name;
  text.append(name, " and choose “Always Open Similar Files” if available. Only the browser can change this setting.");
  dialog.append(text);
  addButton(dialog, "Got it");
  dialog.showModal();
}

function confirmDelete(row, entry, message) {
  const dialog = dialogFor(row, "Delete file");
  const text = document.createElement("p");
  text.textContent = "Permanently delete this file from disk? This cannot be undone.";
  const path = document.createElement("bdi");
  path.textContent = entry.path;
  text.append(path);
  dialog.append(text);
  addButton(dialog, "Cancel");
  addButton(dialog, "Delete file", async () => {
    await browser.downloads.removeFile(entry.id);
    // Firefox can keep reporting exists=true until its own panel opens.
    try {
      await browser.storage.session.set({ ["deleted:" + entry.id]: true });
    } catch {
      message.textContent = "File deleted. Open the browser’s Downloads panel to refresh its status.";
    }
  }, message).className = "delete-file";
  dialog.showModal();
}

function createMenu(row, label, message) {
  const dialog = dialogFor(row, label);
  dialog.classList.add("action-menu");
  dialog.setAttribute("role", "menu");
  const item = (text, action, { disabled = false, isSeparated = false } = {}) => {
    const button = addButton(dialog, text, action, message);
    button.setAttribute("role", "menuitem");
    button.disabled = disabled;
    button.classList.toggle("separator", isSeparated);
    button.tabIndex = -1;
    return button;
  };
  return { dialog, item };
}

function openMenu(dialog, row, { clientX, clientY }, { goBack, focused } = {}) {
  const buttons = [...dialog.querySelectorAll("button:enabled")];
  dialog.addEventListener("keydown", e => {
    e.stopPropagation();
    const active = document.activeElement;
    const index = buttons.indexOf(active);
    const last = buttons.length - 1;
    const next = {
      ArrowDown: index === last ? 0 : index + 1,
      ArrowUp: index <= 0 ? last : index - 1,
      Home: 0,
      End: last,
    }[e.key];
    if (e.key === "Tab") dialog.close();
    if (e.key === "ArrowRight" && active.hasAttribute("aria-haspopup")) active.click();
    if (e.key === "ArrowLeft" && goBack) {
      dialog.close();
      goBack();
    }
    if (next !== undefined) {
      e.preventDefault();
      buttons[next].focus();
    }
  });
  dialog.showModal();
  const rect = row.getBoundingClientRect();
  const x = clientX || rect.left + 12;
  const y = clientY || rect.bottom;
  dialog.style.left = Math.max(4, Math.min(x, window.innerWidth - dialog.offsetWidth - 4)) + "px";
  dialog.style.top = Math.max(4, Math.min(y, window.innerHeight - dialog.offsetHeight - 4)) + "px";
  (focused ?? buttons[0]).focus({ preventScroll: true });
}

function showCopyChoices(event, row, entry, options) {
  const { message, pathFormat, templates } = options;
  const { dialog, item } = createMenu(row, `Copy ${entry.name} as`, message);
  for (const choice of getCopyChoices(entry, pathFormat, templates)) {
    item(choice.label, () => copyChoice(choice, message), choice);
  }
  openMenu(dialog, row, event, {
    goBack: () => showActions(event, row, entry, options, { isReturning: true }),
  });
}

export function showActions(event, row, entry, options, { isReturning = false } = {}) {
  event.preventDefault();
  const { message, clearPreview, restorePreview, forget } = options;
  const { dialog, item } = createMenu(row, entry.name, message);
  if (entry.isEarlier) {
    // No download stands behind a remembered path, so it can only be copied.
    const copyEarlier = item("Copy As", () => showCopyChoices(event, row, entry, options));
    copyEarlier.setAttribute("aria-haspopup", "menu");
    item("Copy for…", options.preview);
    item("Forget This Path", () => forget(entry), { isSeparated: true });
    openMenu(dialog, row, event, { focused: isReturning ? copyEarlier : undefined });
    return;
  }
  const ifPresent = { disabled: entry.isMissing };
  item("Open", () => openFile(entry, message), ifPresent);
  item("Always Open Similar Files…", () => explainAlwaysOpen(row, entry));
  const reveal = item("Show in Folder", () => browser.downloads.show(entry.id), ifPresent);
  browser.runtime.getPlatformInfo().then(({ os }) => {
    if (os === "mac") reveal.textContent = "Show in Finder";
  });
  const copyAs = item("Copy As", () => showCopyChoices(event, row, entry, options));
  copyAs.setAttribute("aria-haspopup", "menu");
  item("Copy for…", options.preview);
  item("Copy Download Link", () => copyLink(entry, message));
  item("Delete File…", () => confirmDelete(row, entry, message), { ...ifPresent, isSeparated: true });
  item("Remove from History", () => browser.downloads.erase({ id: entry.id }));
  if (clearPreview) item("Clear Preview Panel", clearPreview, { isSeparated: true });
  if (restorePreview) item("Show Cleared Downloads", restorePreview);
  openMenu(dialog, row, event, { focused: isReturning ? copyAs : undefined });
}
