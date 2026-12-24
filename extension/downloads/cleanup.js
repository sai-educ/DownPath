// The "Clean up" dialog of the downloads page.
import { deleteCopies, findCleanup, removeMissing } from "../lib/cleanup.js";

const MAX_NAMES = 20;

const byId = (id) => document.getElementById(id);
const dialog = byId("cleanup");
const status = byId("cleanup-status");
const choices = byId("cleanup-choices");
const confirmation = byId("cleanup-confirm");
const removeButton = byId("remove-missing");
const deleteButton = byId("delete-copies");

let found = { missing: [], copies: [] };
let latestLook = 0;

const count = (number, one, many) => (number === 1 ? `1 ${one}` : `${number} ${many}`);

function showStep(step) {
  choices.hidden = step !== "choices";
  confirmation.hidden = step !== "confirm";
}

function showChoices() {
  const { missing, copies } = found;
  byId("missing-count").textContent = missing.length
    ? `${count(missing.length, "file was", "files were")} moved or deleted. Removing them from the list changes nothing on disk.`
    : "No files are marked as moved or deleted.";
  byId("copies-count").textContent = copies.length
    ? `${count(copies.length, "file is a later copy", "files are later copies")} of an earlier download, with the same name and size.`
    : "No duplicate copies.";
  removeButton.hidden = !missing.length;
  deleteButton.hidden = !copies.length;
  showStep("choices");
}

// Reads the whole list again, because it may have changed since.
async function look(result = "") {
  const currentLook = ++latestLook;
  showStep("");
  status.textContent = [result, "Looking through your downloads…"].filter(Boolean).join(" ");
  try {
    const next = await findCleanup();
    if (currentLook !== latestLook) return;
    found = next;
    status.textContent = result;
    showChoices();
  } catch (error) {
    console.error(error);
    if (currentLook === latestLook) status.textContent = "Could not look through your downloads. Close this and try again.";
  }
}

function confirmDelete() {
  const { copies } = found;
  const files = count(copies.length, "file", "files");
  byId("confirm-text").textContent = `Permanently delete ${copies.length === 1 ? "this file" : `these ${files}`} from disk? ` +
    "DownPath keeps the earliest download of each. It compares names and sizes, not contents, and cannot check " +
    "that the earliest copy is still there. This cannot be undone.";
  const shown = copies.slice(0, MAX_NAMES).map(({ path }) => {
    const item = document.createElement("li");
    const text = document.createElement("bdi");
    text.textContent = path;
    item.append(text);
    return item;
  });
  if (copies.length > MAX_NAMES) {
    const more = document.createElement("li");
    more.textContent = `and ${copies.length - MAX_NAMES} more`;
    shown.push(more);
  }
  byId("copies-list").replaceChildren(...shown);
  byId("confirm-delete").textContent = `Delete ${files}`;
  status.textContent = "";
  showStep("confirm");
  byId("cancel-delete").focus();
}

async function run(action, entries, describe) {
  showStep("");
  status.textContent = "Working…";
  const done = await action(entries);
  const failed = entries.length - done;
  const problem = failed ? ` ${count(failed, "file", "files")} could not be changed.` : "";
  await look(describe(done) + problem);
}

byId("clean-up").addEventListener("click", () => {
  dialog.showModal();
  return look();
});
removeButton.addEventListener("click", () =>
  run(removeMissing, found.missing, (done) => `Removed ${count(done, "file", "files")} from the list.`));
deleteButton.addEventListener("click", confirmDelete);
byId("cancel-delete").addEventListener("click", showChoices);
byId("confirm-delete").addEventListener("click", () =>
  run(deleteCopies, found.copies, (done) => `Deleted ${count(done, "file", "files")} from disk.`));
byId("close-cleanup").addEventListener("click", () => dialog.close());
// A look that ends after closing must not change what the next one shows.
dialog.addEventListener("close", () => { latestLook++; });
