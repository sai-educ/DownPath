# DownPath menu for Zen

Adds **Copy local file path** to the top of the menu you see when you right-click
a file in Zen Browser's Downloads panel.

This add-on is separate from the DownPath extension and works without it. It is
unofficial and works only in Zen Browser. For Firefox, use the
[Firefox script](../firefox-script/README.md) instead.

## Before you start

Zen blocks this kind of add-on by default. You need to change two settings, and
both make Zen less strict about every add-on, not only this one:

| Setting | Change to | What it allows |
| --- | --- | --- |
| `extensions.experiments.enabled` | `true` | Add-ons that change the browser itself |
| `xpinstall.signatures.required` | `false` | Add-ons that Mozilla has not checked and signed |

After this, install add-ons only from people you trust.

## Install

1. In this project's folder, run `npm run build:zen`. It creates
   `dist/downpath-zen-menu.xpi`.
2. In Zen, open `about:config` and change the two settings above.
3. Open `about:addons`, select the gear button, then **Install Add-on From File**.
4. Choose `dist/downpath-zen-menu.xpi` and confirm.

Right-click any file in the Downloads panel to see the new item.

### Try it without turning off signature checks

Change only `extensions.experiments.enabled`. Then open
`about:debugging#/runtime/this-firefox`, select **Load Temporary Add-on** and
choose `zen-script/manifest.json`. The item stays until you close Zen.

## Remove

1. Open `about:addons` and remove **DownPath menu for Zen**.
2. In `about:config`, reset the two settings.

## Good to know

- It always copies the plain path. DownPath's path format does not apply here.
- It depends on how Zen builds its menu, so a future Zen update could stop it
  from working.
