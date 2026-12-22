import { getLatestDownload } from "./downloads.js";
import { formatPath } from "./paths.js";
import { loadPathFormat } from "./settings.js";

// Copies the path of the newest download in the saved format. The outcome is
// "copied", "failed" or "empty".
export async function copyNewestPath() {
  let name = "";
  try {
    const [newest, format] = await Promise.all([getLatestDownload(), loadPathFormat()]);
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
