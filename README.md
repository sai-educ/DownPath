<img src="extension/icons/icon-128.png" width="72" alt="">

# DownPath

Copy the full path of any file you download, in Firefox and Zen Browser.

[What’s new in DownPath](CHANGELOG.md) · [Frequently asked questions](https://github.com/sai-educ/DownPath/discussions/2)

![The DownPath popup, with a file path just copied](store/screenshot-1-copy.png)

## Features

- **One-click copy.** See your five newest downloads and copy any file's path.
  **All downloads** opens the full list. Scroll or use **Show more downloads**
  to load the next 75 files. Search covers the entire current browsing mode.
- **File actions.** Click a row to open its file. Right-click to reveal it
  in Finder or your file manager, copy its name, folder or download link, or
  manage the download.
- **Keyboard shortcuts.** Copy your newest download's path, or open DownPath,
  from any page. You can choose the keys.
- **Search.** Find any download by its file name in the full list.
- **Drag and drop.** Drag a download’s path into another app as text.
- **Five formats.** Copy a plain path, a file URL or an argument for a POSIX
  shell, PowerShell or Command Prompt.
- **Clear labels.** See each file's type at a glance. DownPath also marks
  duplicates, and files that were moved or deleted.
- **Where and when.** See the icon of the website each file came from, and the date
  and time.
- **Your view.** Choose the popup width, and a comfortable or compact list.
- **Privacy.** DownPath processes download details on your device and makes no
  network requests.

DownPath follows your light or dark mode and works fully from the keyboard.

## Install

Firefox and Zen Browser use the same extension. Keep your browser’s security
settings at their defaults. To try a local copy temporarily, follow these steps.

1. In Firefox or Zen Browser, open `about:debugging#/runtime/this-firefox`.
2. Select **Load Temporary Add-on**.
3. Select `extension/manifest.json` from the project folder, or open
   `dist/downpath-0.17.0.zip` directly if you have built the extension.

If the toolbar icon is blank and the popup says **File not found**, use
**Load Temporary Add-on** again and select the built ZIP. The archive
contains the popup, toolbar icons and scripts together. Keep the file in
place while the extension is loaded. To create the ZIP from a fresh checkout,
follow the [development instructions](#development) and run `npm run build`.
The separate Zen menu experiment is retired.

DownPath stays until you close the browser. It needs Firefox 142 or later on
macOS, Windows or Linux.

## Use

### Open or manage a download

Click anywhere on a row except **Copy path** to open the file. Right-click
the row for more actions. You can also Tab to the file, then press Enter to
open it or Shift+F10 to show its menu.

- **Copy As** copies the file name, the folder path, a Markdown link or the
  path in any format, without changing your saved format. The folder path uses
  your saved format.
- **Copy Download Link** copies the original download URL. Check for private
  tokens before sharing it.
- **Delete File** asks before permanently deleting the file from disk.
  **Remove from History** removes the download record and keeps the file.
- **Clear Preview Panel** hides earlier downloads in the toolbar popup for
  this browsing mode. **All downloads** still lists them, and the keyboard
  shortcut still works. To bring them back, choose **Show cleared downloads**
  in the empty popup, or **Show Cleared Downloads** in the right-click menu.
- **Always Open Similar Files** shows where to set this preference in the
  browser’s own Downloads panel. The browser controls which file types qualify.

### Copy any download's path

Select the DownPath button in the toolbar, then **Copy path** next to the file.

You can also use the keyboard. In the popup, press 1 to 5 to copy that row's
path. In either list, press Up or Down to move between files, and Enter to copy.

### Drag a path into another app

Drag a download row into a text field to insert its path in the selected
format. To attach the file itself, use your browser’s Downloads panel or
your file manager.

### Copy the newest download's path

Press the shortcut on any page. You do not need to open DownPath.

| System | Shortcut |
| --- | --- |
| macOS | Control+Shift+C |
| Windows and Linux | Alt+Shift+C |

The DownPath button shows ✓ when the path is copied, or ! if there is nothing to
copy or the selected format cannot represent the path safely. The shortcut
skips downloads Firefox already marks as missing.

If the saved format is unavailable, DownPath leaves your clipboard unchanged.
Choose a format again in the popup's settings or in **All downloads** to
restore copying and dragging.

### Open DownPath from the keyboard

| System | Shortcut |
| --- | --- |
| macOS | Control+Shift+D |
| Windows and Linux | Alt+Shift+D |

Then press 1 to 5 to copy a path.

### Change a shortcut

1. Open the browser’s add-on manager at `about:addons` and open DownPath’s preferences.
2. Select **Change shortcut** below the one you want to change.
3. Press the keys you want.

### Choose a path format

Select the gear in the popup, or open **All downloads**, and choose **Copy path
as**. The popup, the full list and the keyboard shortcut use the same saved
format. To use another format once, right-click a file and choose **Copy As**.

| Format | macOS and Linux | Windows |
| --- | --- | --- |
| Plain path | `/Users/ana/My file.pdf` | `C:\Users\ana\My file.pdf` |
| POSIX shell | `'/Users/ana/My file.pdf'` | `'C:\Users\ana\My file.pdf'` |
| PowerShell | `'/Users/ana/My file.pdf'` | `'C:\Users\ana\My file.pdf'` |
| Command Prompt | — | `"C:\Users\ana\My file.pdf"` |
| file:// URL | `file:///Users/ana/My%20file.pdf` | `file:///C:/Users/ana/My%20file.pdf` |

Choose the shell you actually use. Each shell format produces a single
argument for an interactive command. Review it before running a command.
Plain text is unescaped. Paths with invisible control characters are marked,
and shell formats decline those paths. Command Prompt also declines paths
with `%`, `!` or double quotes. Use a file URL when appropriate.

The old **Quoted path** preference maps to PowerShell on Windows and POSIX
shell on macOS and Linux. Choose **Command Prompt** if that is your terminal.

### Show website icons

1. Open the gear in DownPath and turn on **Show website icons**.
   You can also turn them on under **Permissions and data** on
   the extension's details page, where they are called **Access browser tabs**.
2. Select **Allow** when your browser asks.

Icons appear for new downloads, and for earlier ones whose website is still open in
a tab. The cache holds up to 64 sites. Turning icons off clears the cache.

### Change how the list looks

Select the gear in the popup. Changes save automatically. Choose **Done** or
press Escape to return to your downloads.

| Setting | Choices |
| --- | --- |
| Popup width | Standard, wide or extra wide |
| List style | Comfortable shows the folder. Compact shows one line per file. |
| Date and time | Shown or hidden |

To see a file's full path, website and date in any view, point at the file.

### Put DownPath in place of the Downloads button

1. Right-click the toolbar and select **Customize Toolbar**.
2. Drag the browser's Downloads button off the toolbar.
3. Drag DownPath to its place, then select **Done**.

DownPath lists finished downloads only. To see a download's progress, or to pause
it, use the browser's own Downloads page.

## Good to know

Firefox limits what extensions can see, so:

- **The list starts empty each time you open the browser.** It shows only
  downloads made since then.
- **A moved or deleted file may not be marked right away.** Firefox rechecks
  files only when you open its own Downloads panel, and only the files shown
  there.
- **A duplicate is a file with the same name and size as an earlier download.**
  Only the later copies are marked. DownPath ignores numbers that the browser
  adds, such as `(1)`, and cannot look inside files.
- **Some files have no website icon,** for example when the website's tab was
  already closed. To see the website's name, point at the file.
- **The newest download is the one that started last,** even if another finished
  after it.
- **Regular and private downloads stay separate.** If you allow DownPath to run
  in private windows, those windows show only private downloads. Regular windows
  show only regular downloads. This also applies to duplicate labels, clearing
  the preview and the shortcut. Anything you copy goes to your system clipboard.

## Privacy

DownPath stores your settings locally. A copied path can contain your username
or private folder names. Check it before pasting it into a shared document,
chat or terminal.

The standard extension requests four permissions.

| Permission | Why DownPath needs it |
| --- | --- |
| `downloads` | To list downloads, reveal files, delete files on confirmation and remove download records |
| `downloads.open` | To open a file when you select it |
| `clipboardWrite` | To copy a path or download link |
| `storage` | To remember settings and keep website icons, preview cutoffs and deleted download IDs in session memory |

Website icons are off until you turn them on, because they need one more
permission, `tabs`. DownPath then checks your open tabs when a download starts and
when you open the list. It keeps a bounded set of website names, download IDs
and icons in memory for this session. Private downloads never enter the cache.

## Development

The extension runs directly from plain JavaScript and has no runtime
dependencies. For development, use Node.js 22.12 or later and run
`npm ci --ignore-scripts` to install the locked tools.

| Command | What it does |
| --- | --- |
| `npm test` | Runs the tests, including native shell checks on Windows |
| `npm audit` | Checks the locked development tools against npm advisories |
| `npm run benchmark` | Runs the Firefox and Zen benchmarks below |
| `npm run lint` | Checks the extension with Mozilla's `web-ext` tool |
| `npm run build` | Packages the extension for the store |

| Folder | What is in it |
| --- | --- |
| `extension` | The extension. Only this folder goes to the store. |
| `store` | [Store text, screenshots and publishing steps](store/listing.md) |
| `tests` | Automated tests |

### Browser benchmark

Run `npm run benchmark -- firefox` or `npm run benchmark -- zen` to test one
browser. The defaults use the macOS application paths. Set `FIREFOX_BIN` or
`ZEN_BIN` to use a different executable.

Each run uses a disposable profile, a temporary copy of DownPath and
generated downloads. It checks private browsing isolation, page boundaries,
duplicate labels after erasure, live updates, search results, popup actions,
changing shortcuts, the number of rendered rows, and that the list keeps up while
many downloads finish in a row. The popup tests intercept calls to launch apps or write to the clipboard.
Timings are in milliseconds and include the 120 ms typing
delay for search.
Compare runs on the same machine and browser version.

### Manual checks

After you change the code, select **Reload** on the `about:debugging` page. New
permissions and version numbers appear only after you do this. Then check that:

- **Copy path** copies the right path and changes to **Copied**
- clicking a filename or its icon opens that file, and right-clicking shows its menu
- **All downloads** opens the full list, even after clearing the preview
- a file you download twice is marked **Duplicate**
- in the full list, search finds a file by part of its name
- the copy shortcut copies the newest path, the other one opens DownPath, and
  both still work after you change them
- with private access enabled, each browsing mode lists and copies only its own
  downloads, even when the other mode has a newer file or the only file
- each path format pastes correctly
- dragging a file into a text box drops its path

### Release a new version

GitHub checks pushes to `main` and `codex/*` branches. A version tag also sends that version to the
Firefox Add-ons store, and people who installed DownPath there get it automatically
after Mozilla approves it.

1. Raise `version` in `extension/manifest.json`, for example to `0.17.0`.
2. Commit and push the change to `main`.
3. Push a tag with the same number: `git tag v0.17.0`, then `git push origin v0.17.0`.

This needs two repository secrets, `AMO_JWT_ISSUER` and `AMO_JWT_SECRET`, from
Mozilla's [API key page](https://addons.mozilla.org/developers/addon/api/key/).

## License

[MIT](LICENSE)
