import { getLatestDownload } from "./downloads.js";
import { startedBefore } from "./duplicates.js";
import { formatPath } from "./paths.js";
import { loadPathFormat } from "./settings.js";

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
    const [found, format] = await Promise.all([
      findDownload(isPrivate, trail),
      loadPathFormat().catch(() => null),
    ]);
    download = found;
    if (!format) return { outcome: "format-unavailable", download };
    if (!download) return { outcome: "empty", download };
    await navigator.clipboard.writeText(formatPath(download.path, format));
    return { outcome: "copied", download };
  } catch (error) {
    if (error instanceof RangeError) return { outcome: "unsafe", download };
    console.error(error);
    return { outcome: "failed", download };
  }
}
