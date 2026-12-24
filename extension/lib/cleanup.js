// Finds what can be tidied in the whole list of this browsing mode: files
// that are gone, and later copies of a file that was downloaded before.
import { findOriginals, readDownloadPage } from "./downloads.js";
import { createDuplicateIndex } from "./duplicates.js";

async function readEveryDownload(duplicates) {
  const entries = [];
  let cursor = null;
  do {
    const page = await readDownloadPage({ cursor, duplicates });
    entries.push(...page.entries);
    cursor = page.next;
  } while (cursor);
  return entries;
}

// A copy has the same name and size as an earlier download at another path.
// The earliest download of each file is never among the copies.
export async function findCleanup() {
  const duplicates = createDuplicateIndex();
  const entries = await readEveryDownload(duplicates);
  await findOriginals(entries, { duplicates });
  const labeled = entries.map(duplicates.label);
  return {
    missing: labeled.filter(({ isMissing }) => isMissing),
    copies: labeled.filter(({ isMissing, isDuplicate }) => isDuplicate && !isMissing),
  };
}

// Takes the downloads out of the list. No file is touched. Resolves to how
// many were removed.
export async function removeMissing(entries) {
  const results = await Promise.allSettled(entries.map(({ id }) => browser.downloads.erase({ id })));
  return results.filter(({ status }) => status === "fulfilled").length;
}

// Deletes the files from disk, one at a time, because two downloads can have
// saved to the same path. Resolves to how many were deleted.
export async function deleteCopies(entries) {
  let deleted = 0;
  for (const { id } of entries) {
    try {
      await browser.downloads.removeFile(id);
      deleted++;
      // Firefox can keep reporting exists=true until its own panel opens.
      await browser.storage.session.set({ ["deleted:" + id]: true });
    } catch (error) {
      console.error(error);
    }
  }
  return deleted;
}
