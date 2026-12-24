import { getLatestDownload } from "./downloads.js";
import { startedBefore } from "./duplicates.js";
import { formatEntry } from "./copy-text.js";
import { loadCopyFormats } from "./settings.js";

// Finds the newest download, or the next older one after earlier copies. Starts
// again when a newer download has finished, because that is the one to copy now.
// When nothing is older, finds the current one again.
async function findDownload(isPrivate, trail) {
  if (!trail) return getLatestDownload(isPrivate);
  const [newest, older] = await Promise.all([
    getLatestDownload(isPrivate),
    getLatestDownload(isPrivate, trail.current),
  ]);
  return newest && startedBefore(trail.newest, newest) ? newest : older ?? trail.current;
}

// Copies a path in the saved format. The outcome is "copied", "failed",
// "format-unavailable", "unsafe" or "empty".
export async function copyNewestPath(isPrivate, trail = null) {
  let download = null;
  try {
    const [found, formats] = await Promise.all([
      findDownload(isPrivate, trail),
      loadCopyFormats().catch(() => null),
    ]);
    download = found;
    if (!formats) return { outcome: "format-unavailable", download };
    if (!download) return { outcome: "empty", download };
    await navigator.clipboard.writeText(await formatEntry(download, { ...formats, isPrivate }));
    return { outcome: "copied", download };
  } catch (error) {
    if (error instanceof RangeError) return { outcome: "unsafe", download };
    console.error(error);
    return { outcome: "failed", download };
  }
}
