// Copies the path of a download as soon as it finishes, for people who turn
// that on. It uses the saved format, like the keyboard shortcut.
import { formatEntry } from "./copy-text.js";
import { splitPath } from "./paths.js";
import { loadBehavior, loadCopyFormats } from "./settings.js";

const toEntry = ({ id, filename, fileSize }) => ({
  id,
  path: filename,
  ...splitPath(filename),
  ...(fileSize > 0 && { fileSize }),
});

// Takes a download as the browser describes it. Resolves to "off", "copied",
// "format-unavailable", "unsafe" or "failed".
export async function copyFinished(download) {
  const { autoCopy } = await loadBehavior();
  if (!autoCopy || download.state !== "complete" || !download.filename) return "off";
  try {
    const formats = await loadCopyFormats().catch(() => null);
    if (!formats) return "format-unavailable";
    const text = await formatEntry(toEntry(download), { ...formats, isPrivate: download.incognito });
    await navigator.clipboard.writeText(text);
    return "copied";
  } catch (error) {
    if (error instanceof RangeError) return "unsafe";
    console.error(error);
    return "failed";
  }
}
