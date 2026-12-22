# Firefox helper

[DownPath](../README.md#install) works on its own. The separate Firefox helper
runs with browser privileges and is excluded from the extension package.

Use DownPath to copy or drag a path as text. To attach a file, drag it from
Firefox’s Downloads panel or your file manager.

## Remove a previously installed helper

Remove only `downpath.uc.js` from the `chrome/JS` folder of the Firefox profile
where you installed it. Open `about:support`, select **Clear startup cache**
and confirm the restart. You can keep the standard DownPath extension.
