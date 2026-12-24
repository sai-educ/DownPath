import { loadTypeFormats, saveTypeFormats } from "../lib/settings.js";
import { describeTypeFormat, readTypeFormats } from "../lib/type-formats.js";
import { showMessage, showSaved } from "./messages.js";

const input = document.getElementById("type-formats");
const save = document.getElementById("save-type-formats");
const message = document.getElementById("type-formats-message");

const describe = (rules) => rules.map(describeTypeFormat).join("\n");

async function saveRules() {
  const { rules, problem } = readTypeFormats(input.value);
  if (problem) {
    showMessage(message, problem);
    return;
  }
  try {
    await saveTypeFormats(rules);
    input.value = describe(rules);
    showSaved(message, "Saved");
  } catch (error) {
    console.error(error);
    showMessage(message, "Could not save your rules. Try again.");
  }
}

save.addEventListener("click", saveRules);
try {
  input.value = describe(await loadTypeFormats());
} catch (error) {
  console.error(error);
  save.disabled = true; // Saving now would replace rules that are not shown.
  showMessage(message, "Could not load your rules. Reload this page to change them.");
}
