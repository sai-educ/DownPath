import { countRemembered, forgetRemembered, setRememberPaths } from "../lib/remembered.js";
import { loadBehavior, saveBehavior } from "../lib/settings.js";
import { showMessage, showSaved } from "./messages.js";

const autoCopy = document.getElementById("auto-copy");
const rememberPaths = document.getElementById("remember-paths");
const forget = document.getElementById("forget-paths");
const message = document.getElementById("behavior-message");

async function showForget() {
  const count = await countRemembered();
  forget.disabled = count === 0;
  forget.textContent = count === 1 ? "Forget 1 remembered path" : `Forget ${count} remembered paths`;
}

async function save(change, saved = "Saved") {
  try {
    await change();
    showSaved(message, saved);
  } catch (error) {
    console.error(error);
    showMessage(message, "Could not save this setting. Try again.");
  }
  await showSettings().catch(console.error);
}

async function showSettings() {
  const behavior = await loadBehavior();
  autoCopy.checked = behavior.autoCopy;
  rememberPaths.checked = behavior.rememberPaths;
  await showForget();
}

autoCopy.addEventListener("change", () => save(() => saveBehavior({ autoCopy: autoCopy.checked })));
rememberPaths.addEventListener("change", () => save(() => setRememberPaths(rememberPaths.checked)));
forget.addEventListener("click", () => save(forgetRemembered, "Forgotten"));
// The background page adds paths while this page is open.
browser.storage.local.onChanged.addListener(() => showForget().catch(console.error));
await showSettings();
