# DownPath script for Firefox

This script makes four changes that Firefox does not let extensions make:

- It adds **Copy local file path** to the top of the menu you see when you
  right-click a file in Firefox's own Downloads panel.
- It lets you drag a file, not only its path, from DownPath into another app such
  as Mail.
- It opens DownPath's popup at once, without Firefox's opening animation.
- It makes the corners of DownPath's popup less round.

The script is separate from the DownPath extension, and the menu works without it.
It is unofficial. In Zen Browser, use the [standard DownPath extension](../README.md#install)
with Zen's default security settings.

## Before you start

Firefox cannot run scripts like this by itself. You need a script loader called
[fx-autoconfig](https://github.com/MrOtherGuy/fx-autoconfig). Follow its
instructions if you do not have it yet.

Scripts added this way can control the whole browser, so add only scripts you
trust.

## Install

1. In Firefox, open `about:support`.
2. Next to **Profile Folder**, select **Show in Finder** on macOS or **Open Folder**
   on Windows and Linux.
3. Open the `chrome` folder, then the `JS` folder. If they are missing, the loader
   is not fully installed.
4. Copy `downpath.uc.js` from this folder into `JS`.
5. Go back to `about:support`, select **Clear startup cache** and confirm. Firefox
   restarts.

Right-click any file in the Downloads panel to see the new item. Then open DownPath
and drag a file into another app.

## Remove

Delete `downpath.uc.js` from the `JS` folder, then clear the startup cache again.

## Good to know

- The menu item always copies the plain path. DownPath's path format does not apply
  to it.
- To drag paths instead of files, open DownPath's **Settings** and set **Dragging a
  file drops** to **Its path**.
- To change the corners, edit `10px` in the script, then clear the startup cache
  again.
- It depends on how Firefox builds its menu and popups, so a future Firefox update
  could stop it from working.
