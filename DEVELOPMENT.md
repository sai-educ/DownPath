# Develop and release DownPath

Notes for working on the code. To use DownPath, see the [README](README.md).

## Set up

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

## Load a local copy

1. In Firefox or Zen Browser, open `about:debugging#/runtime/this-firefox`.
2. Select **Load Temporary Add-on**.
3. Select `extension/manifest.json` from the project folder, or the ZIP file in
   `dist/` if you have run `npm run build`.

A local copy stays until you close the browser. Keep the files in place while it
is loaded. If the toolbar icon is blank and the popup says **File not found**, use
**Load Temporary Add-on** again and select the built ZIP. It contains the popup,
toolbar icons and scripts together.

## Browser benchmark

Run `npm run benchmark -- firefox` or `npm run benchmark -- zen` to test one
browser. The defaults use the macOS application paths. Set `FIREFOX_BIN` or
`ZEN_BIN` to use a different executable.

Each run uses a disposable profile, a temporary copy of DownPath and
generated downloads. It checks private browsing isolation, page boundaries,
duplicate labels after erasure, live updates, search results, popup actions,
changing shortcuts, custom formats, web page warnings, filters, selecting
several files, copy presets and preview, formats for file types, earlier sessions, copying when a download
finishes, cleaning up, live progress, pausing, resuming, canceling, retrying,
the number of rendered rows, and that the list keeps up while many downloads
finish in a row. A small local server sends the slow files. The popup tests intercept calls to launch apps or write to the clipboard.
Timings are in milliseconds and include the 120 ms typing
delay for search.
Compare runs on the same machine and browser version.

## Manual checks

After you change the code, select **Reload** on the `about:debugging` page. New
permissions and version numbers appear only after you do this. Then check that:

- **Copy path** copies the right path and changes to **Copied**
- clicking a filename opens that file, and right-clicking shows its menu
- pointing at a row turns its icon into a checkbox, and checking two files leaves
  one **Copy paths** button that copies both paths
- **Copy for…** previews one file or a selection, copies exactly the preview
  text and leaves the default format unchanged
- **All downloads** opens the full list, even after clearing the preview
- a file you download twice is marked **Duplicate**
- in the full list, search finds a file by part of its name
- the copy shortcut copies the newest path, the other one opens DownPath, and
  both still work after you change them
- with private access enabled, each browsing mode lists and copies only its own
  downloads, even when the other mode has a newer file or the only file
- pressing the copy shortcut again quickly copies the next older path, and
  holding it down does not
- the button fills during a large download, in a light and a dark theme, and
  returns to normal afterwards
- each path format pastes correctly, including a custom one
- dragging a file into a text box drops its path
- typing `dp` and a file name in the address bar, then Enter, copies that path
- with **Copy the path when a download finishes** on, a new download's path is on
  the clipboard and the button shows ✓
- after a browser restart with **Remember paths** on, the earlier paths appear
  under **Earlier sessions**, and none of them is from a private window

## Release a new version

GitHub checks pushes to `main` and `codex/*` branches. A push to `main` with a new version number
also does two things:

- It sends that version to the
  [Firefox Add-ons store](https://addons.mozilla.org/en-US/firefox/addon/downpath/). People who
  installed DownPath there get it automatically after Mozilla approves it.
- It adds a [GitHub release](https://github.com/sai-educ/DownPath/releases) with that version's
  notes from the changelog.

To release a version:

1. Raise `version` in `extension/manifest.json`, for example from `0.18.0` to `0.18.1`.
2. Describe the changes in `CHANGELOG.md`, under a heading with the same number: `## 0.18.1`.
   The tests fail without it.
3. Commit and push the change to `main`, or merge a pull request that contains it.

If the version is already in the store, GitHub runs the checks and sends nothing. Mozilla accepts
each version number only once, so raise it for every change you want to publish.

This needs two repository secrets, `AMO_JWT_ISSUER` and `AMO_JWT_SECRET`, from
Mozilla's [API key page](https://addons.mozilla.org/developers/addon/api/key/).
