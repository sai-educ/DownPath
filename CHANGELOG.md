# DownPath changelog

## 0.17.0 (unreleased)

### Download actions

- Click a download row in the toolbar popup or full list to open the file.
  **Copy path** still copies the path, and dragging still works.
- Right-click a row to open the file, show it in Finder or your file manager,
  copy the download link, delete the file, or remove its history entry.
  Deleting a file requires confirmation. Removing its history entry keeps the file.
- Choose **Clear Preview Panel** to hide earlier downloads from the popup.
  They remain available under **See more**. Regular and private previews
  clear independently.
- With the file focused, press Enter or Space to open it, or Shift+F10 to
  open the menu. **Always Open Similar Files** explains how to set the
  preference in the browser’s own Downloads panel.

### Permissions

- DownPath now requests `downloads.open` to open a file when you select it.

### Firefox and Zen

- Added installation guidance for a blank toolbar icon or a missing popup.
  Browser tests now check both toolbar icons and the popup path in the manifest.
