// ==UserScript==
// @name           DownPath for Firefox
// @description    Adds "Copy local file path" to the Downloads menu, lets you drag files out of DownPath, and makes its popup open at once.
// @version        0.16.0
// @include        main
// ==/UserScript==

// Runs once in each browser window. It makes no network requests and saves nothing.
(() => {
  "use strict";

  const ITEM_ID = "downpath-copy-path";
  const EXTENSION_ID = "@downpath.sai-educ";

  // Firefox rounds popups by 24 pixels and opens them with a short animation.
  const POPUP_STYLE = `
    panel:has(#PanelUI-webext-_downpath_sai-educ-BAV) {
      --panel-border-radius: 10px !important;
      transition: none !important;
    }`;

  function copySelectedPath() {
    const element = DownloadsView.richListBox.selectedItem;
    const download = element && DownloadsView.itemForElement(element)?.download;
    if (!download?.succeeded || !download.target.exists) {
      return;
    }
    const { path } = download.target;
    Cc["@mozilla.org/widget/clipboardhelper;1"]
      .getService(Ci.nsIClipboardHelper)
      .copyString(path);
  }

  function addMenuItem() {
    const menu = document.getElementById("downloadsContextMenu");
    if (!menu || document.getElementById(ITEM_ID)) {
      return;
    }
    const item = document.createXULElement("menuitem");
    item.id = ITEM_ID;
    item.setAttribute("label", "Copy local file path");
    item.addEventListener("command", copySelectedPath);
    menu.prepend(item);
  }

  // Firefox lets extensions drag only text, so this swaps the text for the file.
  // It copies what Firefox's own Downloads panel does.
  function addDraggedFile({ target, dataTransfer, isTrusted }) {
    if (!isTrusted || target.contentPrincipal?.addonId !== EXTENSION_ID) {
      return;
    }
    const url = dataTransfer.getData("text/uri-list");
    if (!/^file:\/\/\/(?!\/)/.test(url) || /[\r\n?#]/.test(url)) {
      return;
    }
    try {
      const { file } = Services.io.newURI(url).QueryInterface(Ci.nsIFileURL);
      // Firefox supplies only this window's browsing mode and session here.
      // Check the record before touching the filesystem.
      const records = DownloadsCommon.getData(window)._downloads;
      const known = records.some(({ succeeded, target }) =>
        succeeded && target.exists && target.path === file.path,
      );
      if (!known || !file.exists() || file.isSymlink() || !file.isFile()) {
        return;
      }
      dataTransfer.effectAllowed = "copy";
      dataTransfer.mozSetDataAt("application/x-moz-file", file, 0);
      dataTransfer.mozClearDataAt("text/plain", 0);
    } catch {
      // If Firefox's internal API changes or the file disappears, keep text.
    }
  }

  addMenuItem();
  window.addEventListener("dragstart", addDraggedFile, true);
  windowUtils.loadSheetUsingURIString(
    `data:text/css,${encodeURIComponent(POPUP_STYLE)}`,
    windowUtils.AUTHOR_SHEET,
  );
})();
