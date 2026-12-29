import { acceptsWebsites, copyPresets, formatPreset } from "./copy-presets.js";
import { hasHiddenControls } from "./paths.js";

export function showCopyPreview(entries, onCopied) {
  if (!entries.length) return;
  const dialog = document.getElementById("preview-template").content.cloneNode(true).firstElementChild;
  const preset = dialog.querySelector("select");
  const sources = dialog.querySelector(".preview-sources");
  const include = sources.querySelector("input");
  const preview = dialog.querySelector("textarea");
  const error = dialog.querySelector('[role="alert"]');
  const copy = dialog.querySelector(".preview-copy");
  const count = entries.length;
  const hasWebsites = entries.some(entry => entry.website);
  dialog.querySelector(".preview-count").textContent = count === 1 ? "1 file" : `${count} files`;
  for (const [value, label] of copyPresets(entries)) preset.add(new Option(label, value));

  function update() {
    sources.hidden = !hasWebsites || !acceptsWebsites(preset.value);
    error.textContent = "";
    try {
      preview.value = formatPreset(entries, preset.value, include.checked);
      preview.scrollTop = 0;
      copy.disabled = false;
    } catch {
      preview.value = "";
      copy.disabled = true;
      error.textContent = entries.some(entry => hasHiddenControls(entry.path))
        ? "A path contains hidden characters. Check the file name before copying."
        : "Cannot safely format these paths. Choose another preset.";
    }
  }

  async function copyPreview() {
    if (copy.disabled) return;
    copy.disabled = preset.disabled = include.disabled = true;
    try {
      await navigator.clipboard.writeText(preview.value);
    } catch {
      if (!dialog.open) return;
      copy.disabled = preset.disabled = include.disabled = false;
      error.textContent = "Could not copy. Try again or select the preview text and copy it manually.";
      copy.focus();
      return;
    }
    if (!dialog.open) return;
    dialog.close();
    onCopied();
  }

  preset.addEventListener("change", update);
  include.addEventListener("change", update);
  copy.addEventListener("click", copyPreview);
  dialog.querySelector(".preview-cancel").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => dialog.remove());
  dialog.addEventListener("keydown", event => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      if (!event.repeat) copyPreview();
    }
  });
  update();
  document.body.append(dialog);
  dialog.showModal();
}
