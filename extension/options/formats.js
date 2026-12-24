import { loadTemplates, saveTemplates } from "../lib/settings.js";
import { readTemplates } from "../lib/templates.js";
import { showMessage, showSaved } from "./messages.js";

const input = document.getElementById("templates");
const save = document.getElementById("save-templates");
const message = document.getElementById("formats-message");

async function saveFormats() {
  const { templates, problem } = readTemplates(input.value);
  if (problem) {
    showMessage(message, problem);
    return;
  }
  try {
    const { selection, template } = await saveTemplates(templates);
    input.value = templates.join("\n");
    if (selection === "removed") {
      showMessage(message, "Saved. You removed the format in use, so choose another under “Copy path as” in DownPath.");
    } else if (selection === "edited") {
      showMessage(message, `Saved. DownPath now copies as “${template}”.`);
    } else {
      showSaved(message, "Saved");
    }
  } catch (error) {
    console.error(error);
    showMessage(message, "Could not save your formats. Try again.");
  }
}

save.addEventListener("click", saveFormats);
try {
  input.value = (await loadTemplates()).join("\n");
} catch (error) {
  console.error(error);
  save.disabled = true; // Saving now would replace formats that are not shown.
  showMessage(message, "Could not load your formats. Reload this page to change them.");
}
