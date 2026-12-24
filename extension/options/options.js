import {
  COPY_LATEST_COMMAND,
  describeShortcut,
  findConflict,
  getShortcut,
  isMacOS,
  readShortcut,
  resetShortcut,
  setShortcut,
} from "../lib/shortcut.js";
import { showMessage, showSaved } from "./messages.js";

const RECORDING_HELP = "Press the new shortcut, or Escape to cancel.";

const message = document.getElementById("message");

const isMac = await isMacOS();

// Each command has its own keys and buttons. They share one message.
function setUpShortcut(section) {
  const { command } = section.dataset;
  const current = section.querySelector("kbd");
  const change = section.querySelector(".change");
  const reset = section.querySelector(".reset");

  async function showShortcut() {
    current.textContent = describeShortcut(await getShortcut(command), isMac);
  }

  const isRecording = () => change.classList.contains("is-recording");

  function setRecording(isOn) {
    change.classList.toggle("is-recording", isOn);
    change.textContent = isOn ? "Press keys now" : "Change shortcut";
    showMessage(message, isOn ? RECORDING_HELP : "");
  }

  // Runs an action that returns the command already using the new keys, if any.
  async function save(action, confirmation) {
    try {
      const conflict = await action();
      await showShortcut();
      if (conflict) {
        showMessage(message, `DownPath already uses those keys for “${conflict.description}”. Try different ones.`);
        return;
      }
      showSaved(message, confirmation);
    } catch (error) {
      console.error(error);
      showMessage(message, "Could not save the shortcut. Try a different one.");
    }
  }

  async function saveKeys(shortcut) {
    const conflict = await findConflict(command, shortcut);
    if (!conflict) await setShortcut(command, shortcut);
    return conflict;
  }

  // The browser reveals the default keys only by restoring them.
  async function restoreDefault() {
    const previous = await getShortcut(command);
    await resetShortcut(command);
    const conflict = await findConflict(command, await getShortcut(command));
    if (conflict) await setShortcut(command, previous);
    return conflict;
  }

  function record(event) {
    // Tab still moves to the next control, which also stops recording.
    if (event.key === "Tab" || (!isRecording() && !event.repeat)) {
      return;
    }
    event.preventDefault();
    // Keys held down after saving must not reach the browser's own shortcuts.
    if (event.repeat) {
      return;
    }
    if (event.key === "Escape") {
      setRecording(false);
      return;
    }
    const { shortcut, problem } = readShortcut(event, isMac);
    if (!shortcut) {
      showMessage(message, problem || RECORDING_HELP);
      return;
    }
    setRecording(false);
    save(() => saveKeys(shortcut), "Shortcut saved");
  }

  change.addEventListener("click", () => setRecording(true));
  change.addEventListener("keydown", record);
  change.addEventListener("blur", () => isRecording() && setRecording(false));
  reset.addEventListener("click", () => save(restoreDefault, "Default shortcut restored"));
  showShortcut().catch(console.error);
}

document.querySelectorAll("[data-command]").forEach(setUpShortcut);

// An update can add a command whose default keys someone already chose.
if (await findConflict(COPY_LATEST_COMMAND, await getShortcut(COPY_LATEST_COMMAND))) {
  showMessage(message, "Both shortcuts use the same keys, so only one works. Change one of them.");
}
