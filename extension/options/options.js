import {
  describeShortcut,
  getShortcut,
  isMacOS,
  readShortcut,
  resetShortcut,
  setShortcut,
} from "../lib/shortcut.js";
import { showMessage, showSaved } from "./messages.js";

const RECORDING_HELP = "Press the new shortcut, or Escape to cancel.";

const current = document.getElementById("shortcut");
const change = document.getElementById("change");
const reset = document.getElementById("reset");
const message = document.getElementById("message");

const isMac = await isMacOS();

async function showShortcut() {
  current.textContent = describeShortcut(await getShortcut(), isMac);
}

const isRecording = () => change.classList.contains("is-recording");

function setRecording(isOn) {
  change.classList.toggle("is-recording", isOn);
  change.textContent = isOn ? "Press keys now" : "Change shortcut";
  showMessage(message, isOn ? RECORDING_HELP : "");
}

async function save(action, confirmation) {
  try {
    await action();
    await showShortcut();
    showSaved(message, confirmation);
  } catch (error) {
    console.error(error);
    showMessage(message, "Could not save the shortcut. Try a different one.");
  }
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
  save(() => setShortcut(shortcut), "Shortcut saved");
}

change.addEventListener("click", () => setRecording(true));
change.addEventListener("keydown", record);
change.addEventListener("blur", () => isRecording() && setRecording(false));
reset.addEventListener("click", () => save(resetShortcut, "Default shortcut restored"));
showShortcut();
