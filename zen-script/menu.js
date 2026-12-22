"use strict";

// Adds "Copy local file path" to the top of the right-click menu in the
// browser's own Downloads panel. It makes no network requests and saves nothing.

const ITEM_ID = "downpath-copy-path";
const WINDOW_READY = "browser-delayed-startup-finished";

function copySelectedPath({ DownloadsView }) {
  const element = DownloadsView.richListBox.selectedItem;
  const { path } = DownloadsView.itemForElement(element).download.target;
  Cc["@mozilla.org/widget/clipboardhelper;1"]
    .getService(Ci.nsIClipboardHelper)
    .copyString(path);
}

function addItem(window) {
  const { document } = window;
  const menu = document.getElementById("downloadsContextMenu");
  if (!menu || document.getElementById(ITEM_ID)) {
    return;
  }
  const item = document.createXULElement("menuitem");
  item.id = ITEM_ID;
  item.setAttribute("label", "Copy local file path");
  item.addEventListener("command", () => copySelectedPath(window));
  menu.prepend(item);
}

const openWindows = () => [...Services.wm.getEnumerator("navigator:browser")];

this.downloadsMenu = class extends ExtensionAPI {
  onStartup() {
    openWindows().forEach(addItem);
    Services.obs.addObserver(addItem, WINDOW_READY);
  }

  onShutdown() {
    Services.obs.removeObserver(addItem, WINDOW_READY);
    openWindows().forEach(({ document }) => document.getElementById(ITEM_ID)?.remove());
  }

  getAPI() {
    return { downloadsMenu: {} };
  }
};
