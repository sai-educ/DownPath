import { getLatestDownload } from "./downloads.js";
import { formatPath } from "./paths.js";
import { loadPathFormat } from "./settings.js";

// Copies the path of the newest download in the saved format. The outcome is
// "copied", "failed", "format-unavailable", "unsafe" or "empty".
export async function copyNewestPath(isPrivate) {
  let name = "";
  try {
    const [newest, format] = await Promise.all([
      getLatestDownload(isPrivate),
      loadPathFormat().catch(() => null),
    ]);
    if (!format) return { outcome: "format-unavailable", name };
    if (!newest) {
      return { outcome: "empty", name };
    }
    name = newest.name;
    await navigator.clipboard.writeText(formatPath(newest.path, format));
    return { outcome: "copied", name };
  } catch (error) {
    if (error instanceof RangeError) return { outcome: "unsafe", name };
    console.error(error);
    return { outcome: "failed", name };
  }
}
