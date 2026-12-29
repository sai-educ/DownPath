<img src="extension/icons/icon-128.png" width="72" alt="">

# DownPath

Copy the full path of any file you download, in Firefox and Zen Browser.

[Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/downpath/) · [Changelog](CHANGELOG.md) · [Frequently asked questions](https://github.com/sai-educ/DownPath/discussions/2)

**New in 0.19.0** · [Copy for…](#preview-and-copy-for-another-app) lets you
preview one or more paths for an AI assistant, coding agent, Python notebook,
Markdown document, JSON array or terminal. Click the arrow beside **Copy path**
to try a preset without changing your default format.

![The DownPath popup, with a file path just copied](store/screenshot-1-copy.png)

## Passing local files to language-model agents

If your agent has permission to read local files, you can point it to a paper
and its dataset in one step. Check both downloads, choose **Copy for…** and
select **AI assistant**. Review the paths, optionally include each source
website, then copy the list into your prompt.

## Privacy

DownPath works on your device. It collects no data and makes no network requests
of its own. **Retry** asks your browser to download a file again from its original
link.

Your settings are stored locally. A copied path can contain your username
or private folder names. Check it before pasting it into a shared document,
chat or terminal.

If you turn on **Remember paths after the browser restarts**, DownPath also
stores the path, size, date and website name of up to 100 regular downloads on
your device. It never stores private downloads, and it deletes the list when you
turn the setting off.

The standard extension requests four permissions.

| Permission | Why DownPath needs it |
| --- | --- |
| `downloads` | To list downloads, reveal files, delete files on confirmation and remove download records |
| `downloads.open` | To open a file when you select it |
| `clipboardWrite` | To copy a path or download link |
| `storage` | To remember settings and, if you turn that on, paths from earlier sessions. Also to keep website icons, preview cutoffs, stopped downloads and deleted download IDs in session memory |

Website icons are off until you turn them on, because they need one more
permission, `tabs`. DownPath then checks your open tabs when a download starts and
when you open the list. It keeps a bounded set of website names, download IDs
and icons in memory for this session. Private downloads never enter the cache.

## Features

- **One-click copy.** See your five newest downloads and copy any file's path.
  **All downloads** opens the full list. Scroll or use **Show more downloads**
  to load the next 75 files. Search covers the entire current browsing mode.
- **Copy preview.** Choose a preset for an AI assistant, coding agent, notebook,
  Markdown, JSON or terminal. Check the exact text before copying it.
- **File actions.** Click a row to open its file. Right-click to reveal it
  in Finder or your file manager, copy its name, folder or download link, or
  manage the download.
- **Keyboard shortcuts.** Copy your newest download's path, or open DownPath,
  from any page. You can choose the keys.
- **Search and filters.** Find any download by its file name in the full list,
  or narrow it with `type:pdf`, `site:example.com` or a date.
- **Several paths at once.** Point at a file to turn its icon into a checkbox.
  Check the files you want, then copy all their paths with one button.
- **Drag and drop.** Drag a download’s path into another app as text.
- **Eight formats, and your own.** Copy a plain path, a path from your home
  folder, a file URL or an argument for a POSIX shell, PowerShell, Command
  Prompt, WSL or Git Bash. Add formats such as `@{path}`, and choose a format
  for each file type.
- **Copy on its own.** DownPath can copy each path when its download finishes.
- **Earlier sessions.** DownPath can remember your paths after the browser
  restarts.
- **Address bar.** Type `dp` and part of a file name to copy a path from there.
- **Clean up.** Remove missing files from the list, or delete duplicate copies.
- **Clear labels.** See each file's type at a glance. DownPath also marks
  duplicates, files that were moved or deleted, and web pages saved under
  another file type.
- **Live progress.** The toolbar button fills while files download. Open it to
  see each file's speed and time left, or to pause, resume, cancel or retry.
- **Where and when.** See the icon of the website each file came from, and the date
  and time.
- **Your view.** Choose the popup width, and a comfortable or compact list.
- **Privacy.** DownPath processes download details on your device and makes no
  network requests.

DownPath follows your light or dark mode and works fully from the keyboard.

## Install

**[Get DownPath from Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/downpath/)**

1. Open the link above in Firefox or Zen Browser. Both use the same extension.
2. Select **Add to Firefox**, then **Add**.

DownPath stays installed after you close the browser, and updates arrive
automatically. It needs Firefox 142 or later on macOS, Windows or Linux. Keep
your browser’s security settings at their defaults.

## Use

### Open or manage a download

Click the file name to open the file. Right-click
the row for more actions. You can also Tab to the file, then press Enter to
open it or Shift+F10 to show its menu.

- **Copy As** copies the file name, the folder path, a Markdown link or the
  path in any format, without changing your saved format. The folder path uses
  your saved format, or a plain path if that is a custom one.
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

### Watch a download

While files download, the DownPath button fills with color from the bottom up. It
shows how far all your downloads are together. Regular and private windows each
show their own.

Open DownPath to see each file. Its row fills from left to right and shows the
amount, the speed and the time left. When the file is ready, **Copy path**
takes the place of the other buttons.

| Button | What it does |
| --- | --- |
| **Pause** | Holds the download. **Resume** continues it from the same place. |
| **Cancel** | Stops the download. Its row stays for 30 minutes. |
| **Retry** | Starts a canceled or failed download again |
| **Remove** | Takes a stopped download out of the list |

Some websites cannot continue a download. **Pause** then stops it, and DownPath
tells you so. Select **Retry** to start it again from the beginning. A retry
asks the website for the same link, so it can fail if the link has expired or
needs the page that you downloaded from.

Some websites do not say how large a file is. DownPath then shows the amount and
the speed, but cannot fill the row, and the button is fully colored.

To keep the button still, open the popup's settings and turn off **Show progress
on the icon**.

### Copy any download's path

Select the DownPath button in the toolbar, then **Copy path** next to the file.

You can also use the keyboard. In the popup, press 1 to 5 to copy that row's
path. Downloads in progress do not count. In either list, press Up or Down to move
between files, and Enter to copy.

### Copy several paths at once

1. Point at a file. Its icon turns into a checkbox.
2. Check each file you want. The **Copy path** buttons give way to one
   **Copy paths** button.
3. Select **Copy paths**, or press Command+C or Ctrl+C.

To check every file between two, check the first, then hold Shift and check the
last. You can also hold Command on macOS, or Ctrl on Windows and Linux, and click
anywhere on a row. From the keyboard, move to a file and press Shift+Space.

DownPath copies one path on each line, with the newest first. If the format is a
shell format, it puts the paths on one line with a space between them, ready to
follow a command. To clear the selection, select **Clear** or press Escape.
Dragging a selected file drags all the selected paths.

### Preview and copy for another app

1. Select the arrow beside **Copy path**, or right-click a file and choose
   **Copy for…**. For several files, check their boxes and choose **Copy for…**
   beside **Copy paths**.
2. Choose a preset and review the text. For **AI assistant** and **Markdown /
   Obsidian**, you can include source websites when available. This adds only
   website names, such as `example.com`. Check the paths for private folder names.
3. Select **Copy** or press Command+Enter or Ctrl+Enter. Press Escape to cancel.

![Copy preview for two files with source websites enabled](store/copy-preview.png)

With **Include source websites** enabled, the **AI assistant** preset produces a list like this.

```text
Reference files:
- /Users/ana/Downloads/paper.pdf (research.example)
- /Users/ana/Downloads/data.csv (data.example)
```

**Coding agent** puts `@` before each path for tools that accept that syntax.
**Python / Jupyter** creates a list called `paths`. **Markdown / Obsidian**
creates a list of local file links. You can also copy a JSON array, plain paths
or quoted arguments for your terminal. Choose the shell you use.

The preset applies to this copy only. Your usual format and file type rules
stay the same. DownPath copies text locally. It does not upload files or give
an assistant access to your computer.

### Copy a path when its download finishes

Open DownPath’s preferences and turn on **Copy the path when a download
finishes**. The DownPath button shows ✓ each time. Each finished download
replaces what is on your clipboard, so this is off until you turn it on.

### Keep paths after the browser restarts

Open DownPath’s preferences and turn on **Remember paths after the browser
restarts**. DownPath then keeps the paths of your last 100 downloads on your
device. After a restart, they appear under **Earlier sessions**, below your new
downloads. The popup shows them when it has rows to spare.

You can copy an earlier path, and right-click it for **Copy As** or **Forget This
Path**. DownPath cannot open these files or check that they still exist, because
the browser no longer shares them. Private downloads are never remembered.
Turning the setting off deletes the remembered paths, and so does **Forget
remembered paths**.

### Copy a path from the address bar

Type `dp`, a space and part of a file name in the address bar. Choose a download
and press Enter to copy its path. Press Enter without choosing to copy the first
match. The filters below work there too.

### Search and filter the full list

Type part of a file name in **All downloads**. To narrow the list, add one or
more filters.

| Filter | What it shows |
| --- | --- |
| `type:pdf` | Files with this extension. Separate several with commas: `type:jpg,png`. |
| `type:image` | Files of a kind: `image`, `media`, `document`, `sheet`, `slides`, `archive`, `code` or `app` |
| `site:example.com` | Files from a website whose name contains this text |
| `after:2026-12-01` | Files downloaded on this day or later |
| `before:2026-12-24` | Files downloaded before this day |

A date can also be `today`, `yesterday` or a number of days ago, such as `7d`.
For example, `invoice type:pdf after:7d` finds the PDF invoices of the last week.

### Clean up the list

Select **Clean up…** in **All downloads**. DownPath looks through every download
of the current browsing mode.

- **Remove them from the list** takes out the downloads whose files were moved or
  deleted. It changes nothing on disk.
- **Delete the copies…** permanently deletes the later copies of files that you
  downloaded more than once. DownPath shows the files and asks first.

DownPath keeps the earliest download of each file. It compares names and sizes,
not contents, and it cannot check that the earliest copy is still there. Read the
list before you confirm, because a deleted file cannot be restored.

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

Press it again within two seconds to copy the next older path. The button shows
2, 3 and so on, to tell you how far back you are. The shortcut starts from the
newest again after a pause, or when a newer download finishes.

Press and release the keys. DownPath ignores the repeats when you hold them down,
but if you let go just as they start to repeat, it can step back once. The number
on the button tells you when that happens.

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
| Home-relative path | `~/My file.pdf` | `~\My file.pdf` |
| POSIX shell | `'/Users/ana/My file.pdf'` | `'C:\Users\ana\My file.pdf'` |
| PowerShell | `'/Users/ana/My file.pdf'` | `'C:\Users\ana\My file.pdf'` |
| Command Prompt | — | `"C:\Users\ana\My file.pdf"` |
| WSL shell | `'/Users/ana/My file.pdf'` | `'/mnt/c/Users/ana/My file.pdf'` |
| Git Bash | `'/Users/ana/My file.pdf'` | `'/c/Users/ana/My file.pdf'` |
| file:// URL | `file:///Users/ana/My%20file.pdf` | `file:///C:/Users/ana/My%20file.pdf` |

A home-relative path hides your user name. It is plain text, so do not paste it
into a shell without checking it. A file outside your home folder keeps its full
path. WSL and Git Bash cannot use a Windows network path, so DownPath declines
those.

Choose the shell you actually use. Each shell format produces a single
argument for an interactive command. Review it before running a command.
Plain text is unescaped. Paths with invisible control characters are marked,
and shell formats decline those paths. Command Prompt also declines paths
with `%`, `!` or double quotes. Use a file URL when appropriate.

The old **Quoted path** preference maps to PowerShell on Windows and POSIX
shell on macOS and Linux. Choose **Command Prompt** if that is your terminal.

### Add your own formats

1. Select **Custom formats…** next to **Copy path as**. In the popup, it is in
   the settings.
2. Write one format on each line, up to five, then select **Save formats**.

| Placeholder | What it copies | Example |
| --- | --- | --- |
| `{path}` | The full path | `/Users/ana/My file.pdf` |
| `{name}` | The file name | `My file.pdf` |
| `{folder}` | The folder | `/Users/ana` |
| `{url}` | The file:// URL | `file:///Users/ana/My%20file.pdf` |
| `{quoted}` | The path in double quotes, escaped for code | `"/Users/ana/My file.pdf"` |
| `{home}` | The path from your home folder | `~/My file.pdf` |
| `{stem}` | The file name without its extension | `My file` |
| `{ext}` | The extension, without the dot | `pdf` |
| `{size}` | The size of the file | `2.4 MB` |
| `{source}` | The link the file was downloaded from | `https://example.com/file.pdf` |

`{source}` can contain private tokens, so check it before sharing. DownPath
declines to copy when a file has no size or no web link to put in your format.

For example, `@{path}` suits many AI assistants, and `open({quoted})` suits code.
Your formats appear under **Copy path as** and in the **Copy As** menu.

**Do not use custom formats for shell commands.** No placeholder is escaped for a
shell, not even `{quoted}`, so a file name could run a command. Use the POSIX
shell, PowerShell or Command Prompt format instead.

DownPath declines paths with invisible control characters. It also declines a
path that contains a quotation mark your format uses, unless `{quoted}` escapes it.

If you remove the format in use, copying stops until you choose another one.

### Use another format for some file types

Open DownPath’s preferences and write one rule on each line under **Formats for
file types**, up to ten. A rule is one or more file types, an equals sign and a
format.

```
csv tsv = pd.read_csv({quoted})
image = ![{name}]({url})
sh = posix
```

A type is an extension, such as `pdf`, or a kind, such as `image`. The format is a
built-in one (`plain`, `home`, `posix`, `powershell`, `cmd`, `wsl`, `gitbash` or
`url`) or your own text with placeholders. The first rule that fits a file takes
the place of **Copy path as** when you copy or drag its path, with the keyboard
shortcut too. **Copy As** in the right-click menu is not changed.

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
| Progress on the icon | Shown or hidden |

To see a file's full path, website and date in any view, point at the file.

### Put DownPath in place of the Downloads button

1. Right-click the toolbar and select **Customize Toolbar**.
2. Drag the browser's Downloads button off the toolbar.
3. Drag DownPath to its place, then select **Done**.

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
- **A canceled or failed download stays in the list for 30 minutes,** so that you
  can retry it. After that, start it again from the website.
- **Copying on its own and from the address bar depend on the browser.** If the
  browser declines to change the clipboard, the DownPath button shows ! and your
  clipboard stays as it was.
- **May be a web page** means that the website sent a web page instead of the
  file type in the name. It is often a login or error page, so open the file to
  check. Some websites send a good file with the wrong type.
- **Some files have no website icon,** for example when the website's tab was
  already closed. To see the website's name, point at the file.
- **The newest download is the one that started last,** even if another finished
  after it.
- **Regular and private downloads stay separate.** If you allow DownPath to run
  in private windows, those windows show only private downloads. Regular windows
  show only regular downloads. This also applies to duplicate labels, clearing
  the preview and the shortcut. Anything you copy goes to your system clipboard.

## License

[MIT](LICENSE)
