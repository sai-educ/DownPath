import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { filterByName, getLatestDownload, listDownloads } from "../extension/lib/downloads.js";

// Mimics how Firefox answers downloads.search().
function fakeBrowser(items) {
  const search = async ({ state, orderBy, limit }) => {
    assert.deepEqual(orderBy, ["-startTime"]);
    return items
      .filter((item) => item.state === state)
      .toSorted((a, b) => b.startTime.localeCompare(a.startTime))
      .slice(0, limit);
  };
  return {
    downloads: { search },
    storage: { session: { get: async () => ({ 2: { name: "news.example", icon: "data:image/png;base64,AAAA" } }) } },
  };
}

const OLDER = { id: 1, url: "https://files.example/older.pdf", filename: "/tmp/older.pdf", startTime: "2026-01-01", state: "complete", exists: true };
const NEWER = { id: 2, url: "blob:moz-extension://abc/123", filename: "/tmp/newer.pdf", startTime: "2026-01-02", state: "complete", exists: false };
const UNFINISHED = { id: 3, url: "https://files.example/unfinished.pdf", filename: "/tmp/unfinished.pdf", startTime: "2026-01-03", state: "in_progress", exists: false };

afterEach(() => {
  delete globalThis.browser;
});

test("lists completed downloads, newest first, with where each one came from and when", async () => {
  globalThis.browser = fakeBrowser([OLDER, UNFINISHED, NEWER]);

  assert.deepEqual(await listDownloads(), [
    {
      id: 2,
      path: "/tmp/newer.pdf",
      name: "newer.pdf",
      folder: "/tmp",
      startTime: "2026-01-02",
      isMissing: true,
      isDuplicate: false,
      isPrivate: false,
      website: "news.example",
      websiteIcon: "data:image/png;base64,AAAA",
    },
    {
      id: 1,
      path: "/tmp/older.pdf",
      name: "older.pdf",
      folder: "/tmp",
      startTime: "2026-01-01",
      isMissing: false,
      isDuplicate: false,
      isPrivate: false,
      website: "files.example",
      websiteIcon: "",
    },
  ]);
});

// Each file is [name, size, exists], oldest first.
async function namesOfDuplicates(...files) {
  globalThis.browser = fakeBrowser(
    files.map(([name, fileSize, exists = true], index) => ({
      id: index + 10,
      filename: `/tmp/${name}`,
      url: "https://files.example/",
      startTime: `2026-02-0${index + 1}`,
      state: "complete",
      fileSize,
      exists,
    })),
  );
  const entries = await listDownloads();
  return entries.filter(({ isDuplicate }) => isDuplicate).map(({ name }) => name);
}

test("marks later copies of a file as duplicates, but not the first one", async () => {
  const names = await namesOfDuplicates(["a.pdf", 5], ["a(1).pdf", 5], ["a (2).pdf", 5]);

  assert.deepEqual(names, ["a (2).pdf", "a(1).pdf"]);
});

test("finds duplicates with double extensions", async () => {
  assert.deepEqual(await namesOfDuplicates(["a.tar.gz", 5], ["a(1).tar.gz", 5]), ["a(1).tar.gz"]);
});

// Firefox can still report the first file as existing, because the path does.
test("does not mark a file that replaced an earlier one at the same path", async () => {
  assert.deepEqual(await namesOfDuplicates(["a.pdf", 5], ["a.pdf", 5]), []);
});

test("does not mark files with different contents or names", async () => {
  assert.deepEqual(await namesOfDuplicates(["a.pdf", 5], ["a(1).pdf", 6]), []);
  assert.deepEqual(await namesOfDuplicates(["a.pdf", 5], ["b.pdf", 5]), []);
  assert.deepEqual(await namesOfDuplicates(["a.pdf", 5], ["a.png", 5]), []);
  assert.deepEqual(await namesOfDuplicates(["Plan (2) final.pdf", 5], ["Plan final.pdf", 5]), []);
});

test("does not guess when the size is unknown", async () => {
  assert.deepEqual(await namesOfDuplicates(["a.pdf", -1], ["a(1).pdf", -1]), []);
});

test("does not mark a file when the earlier copy is gone, or when it is gone itself", async () => {
  assert.deepEqual(await namesOfDuplicates(["a.pdf", 5, false], ["a(1).pdf", 5]), []);
  assert.deepEqual(await namesOfDuplicates(["a.pdf", 5], ["a(1).pdf", 5, false]), []);
});

test("finds the most recent completed download", async () => {
  globalThis.browser = fakeBrowser([OLDER, UNFINISHED, NEWER]);

  assert.equal((await getLatestDownload()).path, "/tmp/newer.pdf");
});

test("returns null when there are no completed downloads", async () => {
  globalThis.browser = fakeBrowser([UNFINISHED]);

  assert.equal(await getLatestDownload(), null);
});

const NAMED = [{ name: "Report.pdf" }, { name: "photo.png" }, { name: "re\u0301sume\u0301.pdf" }];

test("filters by file name, ignoring case and outer spaces", () => {
  assert.deepEqual(filterByName(NAMED, " report "), [NAMED[0]]);
});

test("matches accents however the file system stores them", () => {
  assert.deepEqual(filterByName(NAMED, "r\u00e9sum\u00e9"), [NAMED[2]]);
});

test("keeps every download when the search is empty", () => {
  assert.deepEqual(filterByName(NAMED, ""), NAMED);
});
