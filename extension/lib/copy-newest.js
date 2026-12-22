import { getLatestDownload } from "./downloads.js";
import { formatPath } from "./paths.js";
import { loadPathFormat } from "./settings.js";

// Copies the path of the newest download in the saved format. The outcome is
// "copied", "failed" or "empty".
export async function copyNewestPath(isPrivate) {
  let name = "";
  try {
    const [newest, format] = await Promise.all([getLatestDownload(isPrivate), loadPathFormat()]);
    if (!newest) {
      return { outcome: "empty", name };
    }
    name = newest.name;
    await navigator.clipboard.writeText(formatPath(newest.path, format));
    return { outcome: "copied", name };
  } catch (error) {
    console.error(error);
    return { outcome: "failed", name };
  }
}
