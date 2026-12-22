# addons.mozilla.org listing

Copy each part into the matching field when you submit.

## Name

DownPath

## Summary

Copy any download's local file path in one click.

## Description

DownPath copies the full path of any file you download, so you can paste it straight into a terminal, an editor, an AI chat or an upload window.

Select the toolbar button to see your five newest downloads, then copy a path with one click. Or press a shortcut on any page to copy the newest one. Everything runs in your browser, with no accounts and no tracking.

What's in version 0.16.0
• One-click copy, as a plain path, a quoted path or a file:// URL
• A shortcut that copies the newest download's path from any page
• Drag any row to drop the path into another app
• A full list of your downloads, with search by file name
• Clear labels for file types, duplicates, and files that were moved or deleted
• The date and time of each download
• Optional website icons, so you can see where each file came from
• Three popup widths, and a comfortable or compact list
• Light and dark mode

Keyboard shortcuts
• Control+Shift+C on macOS, or Alt+Shift+C on Windows and Linux: copy the newest path
• Up and Down: move between files
• Enter: copy the selected file's path
You can change the first shortcut in the settings.

Good to know
• The list shows downloads made since you opened the browser. Firefox does not share older ones with extensions.
• Firefox only rechecks the files shown in its own Downloads panel, when you open that panel. Until then, a moved or deleted file may not be marked.
• Firefox lets extensions drag a path, but not the file itself. A free script on the project page adds that.
• DownPath also works in Zen Browser.

Privacy
DownPath collects no data and makes no network requests. Website icons are off until you turn them on. They need the optional permission "Access browser tabs", and nothing leaves your device.

Open source: https://github.com/sai-educ/DownPath
Issues and requests: https://github.com/sai-educ/DownPath/issues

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
| Icon | `extension/icons/icon-128.png` |
| Screenshots | `screenshot-1-copy.png`, `screenshot-2-compact.png`, `screenshot-3-settings.png` |

Screenshot captions:

1. Copy the path of any recent download.
2. The compact list in dark mode, one line per file.
3. Choose your own shortcut, popup width and list style.

## Version notes

First release, version 0.16.0.

## Notes to reviewers

The code is plain JavaScript with no build step, libraries or network requests.

To test: download any file, open the DownPath popup and select "Copy path". The shortcut (Control+Shift+C on macOS, Alt+Shift+C elsewhere) copies the newest download's path and briefly shows ✓ on the toolbar button.

Permissions:

- downloads: list completed downloads and read their paths.
- clipboardWrite: copy a path, including from the shortcut, which runs in the background script.
- storage: remember the settings and, for the session only, website names and icons.
- tabs (optional): requested only when the user turns on website icons, in the popup or the settings. When a download starts, the extension looks for the tab it came from and keeps that tab's host name and favicon in storage.session. When the list opens, it does the same for earlier downloads whose website is still open. It keeps only embedded data:image/ icons, so it never fetches anything. It ignores private windows, and clears this data when the permission is removed.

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

For each update, raise `version` in `extension/manifest.json`, build again and upload the new zip file. A version number can only go up, so `0.17.0` or `1.0.0` can follow `0.16.0`.

Firefox shows the short description from `extension/manifest.json` on the details page of the extension. After you publish, it shows the full description from this page instead.
