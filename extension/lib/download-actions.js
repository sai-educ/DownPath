// Keep open() in the user gesture. Firefox rejects calls made after an await.
export async function openFile(entry, message) {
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

async function copyLink(entry, message) {
  // Look up the original URL only on demand. It can contain private tokens
  // or the entire contents of a data URL.
  const [item] = await browser.downloads.search({ id: entry.id });
  if (!item?.url || item.id !== entry.id || item.incognito !== entry.isPrivate) {
    message.textContent = "No download link is available for this file.";
    return;
  }
  await navigator.clipboard.writeText(item.url);
  const confirmation = "Download link copied.";
  message.textContent = confirmation;
  setTimeout(() => {
    if (message.textContent === confirmation) message.textContent = "";
  }, 1800);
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

export function showActions(event, row, entry, message, clearPreview) {
  event.preventDefault();
  const dialog = dialogFor(row, entry.name);
  dialog.classList.add("action-menu");
  dialog.setAttribute("role", "menu");
  const item = (label, action, disabled = false) => {
    const button = addButton(dialog, label, action, message);
    button.setAttribute("role", "menuitem");
    button.disabled = disabled;
    button.tabIndex = -1;
    return button;
  };
  item("Open", () => openFile(entry, message), entry.isMissing);
  item("Always Open Similar Files…", () => explainAlwaysOpen(row, entry));
  const reveal = item("Show in Folder", () => browser.downloads.show(entry.id), entry.isMissing);
  browser.runtime.getPlatformInfo().then(({ os }) => {
    if (os === "mac") reveal.textContent = "Show in Finder";
  });
  item("Copy Download Link", () => copyLink(entry, message));
  item("Delete File…", () => confirmDelete(row, entry, message), entry.isMissing).className = "separator";
  item("Remove from History", () => browser.downloads.erase({ id: entry.id }));
  if (clearPreview) item("Clear Preview Panel", clearPreview).className = "separator";

  const buttons = [...dialog.querySelectorAll("button:enabled")];
  dialog.addEventListener("keydown", e => {
    e.stopPropagation();
    const index = buttons.indexOf(document.activeElement);
    const last = buttons.length - 1;
    const next = {
      ArrowDown: index === last ? 0 : index + 1,
      ArrowUp: index <= 0 ? last : index - 1,
      Home: 0,
      End: last,
    }[e.key];
    if (e.key === "Tab") dialog.close();
    if (next !== undefined) {
      e.preventDefault();
      buttons[next].focus();
    }
  });
  dialog.showModal();
  const rect = row.getBoundingClientRect();
  const x = event.clientX || rect.left + 12;
  const y = event.clientY || rect.bottom;
  dialog.style.left = Math.max(4, Math.min(x, window.innerWidth - dialog.offsetWidth - 4)) + "px";
  dialog.style.top = Math.max(4, Math.min(y, window.innerHeight - dialog.offsetHeight - 4)) + "px";
  buttons[0].focus({ preventScroll: true });
}
