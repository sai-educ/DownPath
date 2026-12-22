# Retired Zen menu experiment

Use the [standard DownPath extension](../README.md#install) in Zen Browser.
The toolbar button and keyboard shortcut work with Zen's default security
settings.

This folder preserves the source of an experimental Downloads menu integration.
It uses privileged browser APIs and is excluded from the release package.
Do not disable add-on signature checks or enable experimental APIs for DownPath.
Those preferences affect other add-ons in the same browser profile.

## Restore Zen's defaults after an earlier installation

1. Open `about:addons` and remove **DownPath menu for Zen** if it is installed.
   You can keep the standard **DownPath** extension.
2. Open `about:config`. For each preference you changed for this experiment,
   search for its name and use **Reset** to restore its default value.
   - `xpinstall.signatures.required`
   - `extensions.experiments.enabled`
3. Restart Zen. This also unloads a temporary copy of the experiment.
