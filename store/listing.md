# addons.mozilla.org listing

Copy each part into the matching field when you submit.

## Name

DownPath

## Summary

Copy any download's local file path in one click.

## Description

DownPath copies the full local path of any file you download, ready to paste into a terminal, a code editor, a script or an AI assistant. It runs entirely on your device, collects no data and makes no network requests.

**Why use it**

Research, writing and programming often depend on knowing exactly where a file is stored. Finding that location by hand means opening a folder, searching for the file and copying its details. DownPath reduces this to one click.

**Main features**

- **One-click copy.** Select the toolbar button to see your five newest downloads, then copy any path.
- **File actions.** Click a download to open it. Right-click to reveal it in the file manager, copy its name, folder, Markdown link or download link, delete the file with confirmation, remove a history entry or clear the preview.
- **Keyboard shortcuts.** Copy the path of your newest download from any page. Press Control+Shift+C on macOS, or Alt+Shift+C on Windows and Linux. Press D instead of C to open DownPath, then 1 to 5 to copy a path. Press the copy shortcut again to step back to older files. You can choose different keys.
- **Eight path formats, and your own.** Copy a plain path, a path from your home folder, a file URL or an argument quoted for a POSIX shell, PowerShell, Command Prompt, WSL or Git Bash. Add your own formats for AI assistants or code, and choose a format for each file type.
- **Several paths at once.** Select files and copy all their paths together.
- **Copy on its own.** If you turn this on, DownPath copies each path when its download finishes.
- **Address bar.** Type dp and part of a file name to copy a path.
- **Clear labels.** Recognize file types, duplicates, files that were moved or deleted, and web pages saved under another file type.
- **Live progress.** The toolbar button fills with color while files download. Open DownPath to see each file's amount, speed and time left, or to pause, resume, cancel or retry a download. You can turn off the progress on the button.
- **Full list.** Browse 75 downloads at a time and search the entire list by file name, file type, website or date.
- **Earlier sessions.** If you turn this on, DownPath remembers the paths of your last 100 regular downloads after the browser restarts.
- **Clean up.** Remove missing files from the list, or delete duplicate copies after you confirm.
- **Drag and drop.** Drag a file from the list to insert its path in another application.
- **Adjustable display.** Choose the width, a comfortable or compact list, and whether to show dates. Light and dark modes are supported.

**Privacy and permissions**

DownPath reads your list of downloads and stores your settings on your device. It opens files, manages downloads and writes to the clipboard only when you ask it to. Copying when a download finishes and remembering paths are off until you turn them on. Remembered paths stay on your device and never include private downloads. Website icons are optional and off by default. If you turn them on, Firefox asks for access to your tabs, which DownPath uses only to find each website's name and icon.

If you enable private browsing access, DownPath keeps regular and private downloads separate in the list, duplicate labels, progress and shortcut. Copied paths go to your system clipboard.

**Limitations**

- The list shows files downloaded since you opened the browser. Firefox does not share older ones with extensions. DownPath can remember their paths if you turn that on, but it cannot open those files.
- A moved or deleted file may not be marked until you open Firefox's own Downloads panel.
- Dragging inserts the path, not the file itself.

DownPath is open source under the MIT License: https://github.com/sai-educ/DownPath

## Other fields

| Field | Value |
| --- | --- |
| Category | Download Management |
| Platforms | Windows, macOS and Linux (not Android) |
| License | MIT |
| Homepage | https://github.com/sai-educ/DownPath |
| Support site | https://github.com/sai-educ/DownPath/issues |
| Privacy policy | Not needed, because no data leaves the device |
| Source code | Not needed, because the code is not minified or built |
| Tags | download |
| Contributions URL | Leave empty |
| Icon | `icon-32.png`, `icon-64.png`, `icon-128.png` |
| Screenshots | `screenshot-1-copy.png`, `screenshot-2-compact.png`, `screenshot-3-settings.png` |

Screenshot captions:

1. Copy the path of any recent download.
2. The compact list in dark mode, one line per file.
3. Choose your own shortcut, popup width and list style.

## Version notes

Version 0.17.0 adds click-to-open, a right-click menu with more ways to copy, custom formats and formats for file types, a shortcut that opens DownPath, copying several paths at once, pause, resume and retry, search filters, an address bar keyword, clean-up, and two settings that are off by default: copying a path when its download finishes, and remembering paths after a restart. Opening files requires the downloads.open permission.

## Notes to reviewers

The code is plain JavaScript with no build step, libraries or network requests.

To test: download any file, open the DownPath popup and select "Copy path". The shortcut (Control+Shift+C on macOS, Alt+Shift+C elsewhere) copies the newest download's path and briefly shows ✓ on the toolbar button.

Permissions:

- downloads: list downloads, read their paths and URLs, reveal files, pause, resume and cancel downloads, start a stopped download again from its own URL when the user selects Retry, delete files after confirmation and remove download records.
- downloads.open: open the selected download on a user gesture.
- clipboardWrite: copy a download link or a path, including paths copied with the shortcut, from the address bar keyword (dp) and, if the user turns that on, when a download finishes.
- storage: remember the settings and, only if the user turns that on, the paths of the last 100 regular downloads. For the session only: website names, icons, preview cutoffs, stopped downloads and deleted download IDs.
- tabs (optional): requested only when the user turns on website icons, in the popup or the settings. The extension matches the download website to open tabs. It keeps up to 64 site icons and a bounded index of download IDs in storage.session, shared across downloads from the same site. It keeps only embedded data:image/ icons, so it never fetches anything. It ignores private windows, and clears this data when the permission is removed.

## How to publish

### Get ready

1. Search https://addons.mozilla.org to check that the name DownPath is free.
2. Check the extension ID in `extension/manifest.json`. It cannot change after the first submission.
3. Make the GitHub project public, because the store page links to it.
4. Run `npm test`, `npm run lint` and `npm run build`. The last one puts a zip file in `dist/`.

### Submit

1. Sign in at https://addons.mozilla.org/developers/ with a Mozilla account.
2. Select **Submit Your First Add-on**, then **On this site**.
3. Upload the zip file from `dist/`.
4. Choose Firefox for desktop as the platform. Leave Android off.
5. Answer **No** when asked about source code, because nothing is minified or built.
6. Copy the text from this page into the form, then select **Submit Version**.
7. Add the icon and screenshots on the add-on's edit page.

### After you submit

Mozilla checks the file automatically. Its guide says this can take up to 24 hours, or longer if a person reviews it. A person may also review it at any time after it is published.

For each update, follow [Release a new version](../DEVELOPMENT.md#release-a-new-version). GitHub then sends it to Mozilla. A version number can only go up, so `0.17.0` or `1.0.0` can follow `0.16.0`.

Firefox shows the short description from `extension/manifest.json` on the details page of the extension. After you publish, it shows the full description from this page instead.
