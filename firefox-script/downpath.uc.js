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
    const { path } = DownloadsView.itemForElement(element).download.target;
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
  function addDraggedFile({ target, dataTransfer }) {
    if (target.contentPrincipal?.addonId !== EXTENSION_ID) {
      return;
    }
    const url = dataTransfer.getData("text/uri-list");
    if (!url.startsWith("file:")) {
      return;
    }
    const { file } = Services.io.newURI(url).QueryInterface(Ci.nsIFileURL);
    if (file.exists()) {
      dataTransfer.mozClearDataAt("text/plain", 0);
      dataTransfer.mozSetDataAt("application/x-moz-file", file, 0);
      dataTransfer.effectAllowed = "copyMove";
    }
  }

  addMenuItem();
  window.addEventListener("dragstart", addDraggedFile, true);
  windowUtils.loadSheetUsingURIString(
    `data:text/css,${encodeURIComponent(POPUP_STYLE)}`,
    windowUtils.AUTHOR_SHEET,
  );
})();
