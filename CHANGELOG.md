# DownPath changelog

## 0.19.0

- Select the arrow beside **Copy path** or choose **Copy for…** for checked
  files. Preview references for an AI assistant, agent mentions, a Python
  list, Markdown links, a JSON array, plain paths or shell arguments.
  AI references and Markdown links can include source website names.
- Select **Copy** or press Command+Enter or Ctrl+Enter to copy the preview.
  Your saved format and file type rules stay the same.

## 0.18.0

- Point at a download to turn its icon into a checkbox. Check several files, and
  one **Copy paths** button takes the place of the **Copy path** buttons. It works
  in the toolbar popup and in **All downloads**. Clicking an icon no longer opens
  the file. Click anywhere else on the row instead.
- The list no longer moves when you select files.

## 0.17.0

### Toolbar popup

- Downloads appear first. The footer puts the **Open source** link on the
  left and the help and settings buttons on the right.
- Open the [FAQ](https://github.com/sai-educ/DownPath/discussions/2) with
  the question mark or use the gear to adjust width, list style, dates and
  website icons in the popup. Enabling icons opens a browser permission prompt.
- Open **All downloads** to search. The popup keeps **Copy path** on each row
  and moves the format selector to the gear. It removes the **Copy newest**
  button and old settings link. The keyboard shortcut still works.
- Press 1 to 5 to copy the path in that row.

### Download actions

- Click a download row in the toolbar popup or full list to open the file.
  **Copy path** still copies the path, and dragging still works.
- Right-click a row to open the file, show it in Finder or your file manager,
  copy the download link, delete the file, or remove its history entry.
  Deleting a file requires confirmation. Removing its history entry keeps the file.
- Choose **Clear Preview Panel** to hide earlier downloads from the popup.
  They remain available under **All downloads**. Regular and private previews
  clear independently. **Show cleared downloads** brings them back.
- Choose **Copy As** to copy the file name, the folder path, a Markdown link or
  the path in another format, without changing the saved format.
- With the file focused, press Enter or Space to open it, or Shift+F10 to
  open the menu. **Always Open Similar Files** explains how to set the
  preference in the browser’s own Downloads panel.

### Downloads in progress

- The toolbar button fills with color while files download, in light and dark
  themes. Turn this off with **Show progress on the icon**.
- The popup and **All downloads** show each file as it downloads, with its
  amount, speed and time left. Select **Cancel** to stop it.
- Select **Pause** to hold a download and **Resume** to continue it. A canceled
  or failed download stays for 30 minutes with **Retry** and **Remove**.

### Copying

- Select several files with Command-click or Ctrl-click, Shift-click or
  Shift+Space, then copy all their paths together.
- New formats: **Home-relative path**, such as `~/Downloads/file.pdf`, and **WSL
  shell** and **Git Bash** for Windows paths.
- Turn on **Copy the path when a download finishes** in the preferences to have
  each new path on your clipboard without opening DownPath.
- Type `dp` and part of a file name in the address bar to copy a path.

### Finding downloads

- Narrow the full list with `type:pdf`, `type:image`, `site:example.com`,
  `after:2026-12-01` or `before:today`.
- Turn on **Remember paths after the browser restarts** to keep the paths of
  your last 100 regular downloads. They appear under **Earlier sessions**.
  Private downloads are never remembered.
- **Clean up…** in the full list removes missing files from the list, or
  deletes the later copies of duplicate files after you confirm.

### Custom formats

- Write up to five formats of your own, such as `@{path}` or `open({quoted})`.
  They appear under **Copy path as** and in the **Copy As** menu.
- New placeholders: `{home}`, `{stem}`, `{ext}`, `{size}` and `{source}`.
- Choose a format for some file types only, such as
  `csv = pd.read_csv({quoted})`, under **Formats for file types** in the
  preferences.

### Warnings

- **May be a web page** marks a file that the website sent as a web page under
  another file type, such as a PDF that is really a login page.

### Keyboard shortcuts

- Press the copy shortcut again within two seconds to copy the next older path.
- Open DownPath with Control+Shift+D on macOS, or Alt+Shift+D on Windows and
  Linux. Change either shortcut in the add-on's preferences. DownPath now warns
  you when both would use the same keys.

### Fixes

- The list now keeps up while many downloads finish in a row. Before, it could
  wait until the last one.

### Performance

- The list shows its rows before it looks for duplicates, and remembers the
  results, so that it refreshes faster while files download.

### Permissions

- DownPath now requests `downloads.open` to open a file when you select it.

### Firefox and Zen

- Added installation guidance for a blank toolbar icon or a missing popup.
  Browser tests now check both toolbar icons and the popup path in the manifest.
