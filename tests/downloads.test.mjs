import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import * as downloads from "../extension/lib/downloads.js";
import { createDuplicateIndex } from "../extension/lib/duplicates.js";

import { fakeBrowser } from "./download-fixture.mjs";

const { findOriginals, getLatestDownload } = downloads;
const { filterEntries: filterByName } = await import("../extension/lib/search-query.js");

// The lists show rows first, then look for duplicates. These do both.
async function listDownloads(maxRows, duplicates = createDuplicateIndex()) {
  const entries = await downloads.listDownloads(maxRows, { duplicates });
  await findOriginals(entries.slice(0, maxRows), { duplicates });
  return entries.map(duplicates.label);
}

async function readDownloadPage({ duplicates = createDuplicateIndex(), signal, ...options } = {}) {
  const page = await downloads.readDownloadPage({ duplicates, signal, ...options });
  await findOriginals(page.entries, { duplicates, signal });
  return { ...page, entries: page.entries.map(duplicates.label) };
}

const OLDER = { id: 1, url: "https://files.example/older.pdf", filename: "/tmp/older.pdf", startTime: "2026-01-01", state: "complete", exists: true, incognito: false };
const NEWER = { id: 2, url: "https://news.example/file", filename: "/tmp/newer.pdf", startTime: "2026-01-02", state: "complete", exists: false, incognito: false };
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
      mayBeWebPage: false,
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
      mayBeWebPage: false,
      isDuplicate: false,
      isPrivate: false,
      website: "files.example",
      websiteIcon: "",
    },
  ]);
});

test("each list counts duplicates only within its own browsing mode", async () => {
  const privateFile = { ...OLDER, incognito: true, fileSize: 5 };
  const regular = { ...NEWER, filename: "/tmp/older(1).pdf", exists: true, fileSize: 5 };
  globalThis.browser = fakeBrowser([privateFile, regular]);

  const regularList = await listDownloads();
  assert.deepEqual(regularList.map((item) => item.id), [regular.id]);
  assert.equal(regularList[0].isDuplicate, false);

  browser.extension.inIncognitoContext = true;
  browser.storage.session.get = async keys => {
    assert.ok(keys.every(key => key.startsWith("deleted:")), "Private lists should not load regular icons");
    return {};
  };
  const privateList = await listDownloads();
  assert.deepEqual(privateList.map((item) => item.id), [privateFile.id]);
  assert.equal(privateList[0].isPrivate, true);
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
      incognito: false,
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

test("the newest available download skips missing files", async () => {
  globalThis.browser = fakeBrowser([OLDER, UNFINISHED, NEWER]);

  assert.equal((await getLatestDownload()).path, "/tmp/older.pdf");
  globalThis.browser = fakeBrowser([NEWER]);
  assert.equal(await getLatestDownload(), null);
});

test("Copy newest skips newer files from the other mode and never falls back to it", async () => {
  const privateFile = { ...NEWER, incognito: true, exists: true };
  globalThis.browser = fakeBrowser([OLDER, privateFile]);
  assert.equal((await getLatestDownload()).id, OLDER.id);
  browser.extension.inIncognitoContext = true;
  assert.equal((await getLatestDownload()).id, privateFile.id);

  globalThis.browser = fakeBrowser([privateFile]);
  assert.equal(await getLatestDownload(), null);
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

test("popup reads six records and targeted duplicate matches, including an older original", async () => {
  const files = Array.from({ length: 2000 }, (_, id) => ({
    ...OLDER, id, filename: "/tmp/file" + id + ".txt", fileSize: 12,
    startTime: new Date(1600000000000 + id).toISOString(),
  }));
  files[0].filename = "/tmp/a+[v1].tar.gz";
  files[1999].filename = "/tmp/a+[v1](2).tar.gz";
  globalThis.browser = fakeBrowser(files);
  const search = browser.downloads.search;
  let read = 0;
  browser.downloads.search = async (query) => {
    const rows = await search(query);
    read += rows.length;
    return rows;
  };
  const results = await listDownloads(5);
  assert.equal(results.length, 6);
  assert.equal(results[0].isDuplicate, true);
  assert.ok(read <= 12, "unexpected records returned: " + read);
});

test("the popup fills five rows even if the newest downloads are private", async () => {
  globalThis.browser = fakeBrowser(Array.from({ length: 20 }, (_, id) => ({
    ...OLDER, id, incognito: id < 14,
  })));
  assert.deepEqual((await listDownloads(5)).map((entry) => entry.id), [19, 18, 17, 16, 15, 14]);
});

test("popup recognizes both placements of a copy counter on a double extension", async () => {
  const names = ["file.tar.gz", "file.tar(1).gz", "file(2).tar.gz"];
  globalThis.browser = fakeBrowser(names.map((name, index) => ({
    ...OLDER, id: index, filename: "/tmp/" + name, fileSize: 32, startTime: "2026-02-0" + (index + 1),
  })));
  assert.equal((await listDownloads(1))[0].isDuplicate, true);
  names[0] = "file.tar(3).gz";
  globalThis.browser = fakeBrowser(names.map((name, index) => ({
    ...OLDER, id: index, filename: "/tmp/" + name, fileSize: 32, startTime: "2026-02-0" + (index + 1),
  })));
  assert.equal((await listDownloads(1))[0].isDuplicate, true);
});

test("10,000 records in the other mode require only a single bounded query per action", async () => {
  for (const incognito of [false, true]) {
    globalThis.browser = fakeBrowser(Array.from({ length: 10000 }, (_, id) => ({ ...OLDER, id, incognito })));
    browser.extension.inIncognitoContext = !incognito;
    assert.equal(await getLatestDownload(), null);
    assert.deepEqual(await listDownloads(5), []);
    assert.deepEqual(browser.requests.map(r => r.count), [1, 6]);
  }
});

test("repeated names use an oldest-first lookup without transferring all 10,000 copies", async () => {
  globalThis.browser = fakeBrowser(Array.from({ length: 10000 }, (_, id) => ({
    ...OLDER, id, fileSize: 15, filename: id ? "/tmp/report(1).pdf" : "/tmp/report.pdf",
  })));
  const rows = await listDownloads(5);
  assert.equal(rows[0].isDuplicate, true);
  assert.ok(browser.requests.reduce((sum, r) => sum + r.count, 0) <= 12);
});

test("a time cursor does not drop files that share a timestamp", async () => {
  globalThis.browser = fakeBrowser(Array.from({ length: 160 }, (_, id) => ({ ...OLDER, id })));
  const first = await readDownloadPage();
  assert.equal(first.entries.length, 75);
  assert.equal(browser.requests[0].limit, 76);
  const second = await readDownloadPage({ cursor: first.next });
  const third = await readDownloadPage({ cursor: second.next });
  assert.deepEqual([...first.entries, ...second.entries, ...third.entries].map(r => r.id),
    Array.from({ length: 160 }, (_, i) => 159 - i));
  assert.equal(third.next, null);
});

test("an unrelated case variant cannot hide the original from search results", async () => {
  const names = ["A.txt", "A (1).txt", "a.txt", "a (2).txt"];
  globalThis.browser = fakeBrowser(names.map((name, id) => ({
    ...OLDER, id, filename: "/tmp/" + name, fileSize: 1,
  })));
  const { entries } = await readDownloadPage({ query: "(2)" });
  assert.equal(entries[0].isDuplicate, true);
});

test("size collisions do not trigger one additional query per visible group", async () => {
  globalThis.browser = fakeBrowser(Array.from({ length: 300 }, (_, id) => ({
    ...OLDER, id, fileSize: id < 225 ? 1 : 2,
    filename: "/tmp/file" + (id % 75) + ".txt",
    startTime: new Date(1700000000000 + id).toISOString(),
  })));
  const { entries } = await readDownloadPage();
  assert.equal(entries.length, 75);
  assert.ok(!entries.some(entry => entry.isDuplicate));
  assert.ok(browser.requests.length <= 4, "queries: " + browser.requests.length);
});

test("matching a folder name does not transfer the entire history", async () => {
  const files = Array.from({ length: 500 }, (_, id) => ({
    ...OLDER, id, filename: (id % 2 ? "/Downloads/" : "C:\\Downloads\\") + id + ".txt",
  }));
  files.push({ ...OLDER, id: 501, filename: "/tmp/downloads\\report.txt" });
  globalThis.browser = fakeBrowser(files);
  const { entries } = await readDownloadPage({ query: "downloads" });
  assert.deepEqual(entries.map(row => row.id), [501]);
  assert.deepEqual(browser.requests.map(q => q.count), [1]);
});

test("a superseded search stops paging through duplicate candidates", async () => {
  const controller = new AbortController();
  globalThis.browser = fakeBrowser(Array.from({ length: 2000 }, (_, id) => ({
    ...OLDER, id, fileSize: 1, filename: id === 1999 ? "/tmp/a(2).txt" : "/tmp/A.txt",
  })));
  const search = browser.downloads.search;
  browser.downloads.search = async filters => {
    const result = await search(filters);
    if (browser.requests.length === 2) controller.abort();
    return result;
  };
  await assert.rejects(readDownloadPage({ query: "(2)", signal: controller.signal }), { name: "AbortError" });
  assert.equal(browser.requests.length, 2);
});

test("a file deleted through DownPath stays in history but is skipped by Copy newest", async () => {
  const latest = { ...NEWER, exists: true };
  globalThis.browser = fakeBrowser([OLDER, latest]);
  browser.storage.session.get = async () => ({ ["deleted:" + latest.id]: true });
  const rows = await listDownloads(5);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].isMissing, true);
  assert.equal(rows[1].isMissing, false);
  assert.equal((await getLatestDownload()).id, OLDER.id);
});

const numbered = (count, change = {}) => Array.from({ length: count }, (_, id) => ({
  ...OLDER, id, filename: "/tmp/file" + id + ".txt", fileSize: 9,
  startTime: new Date(1700000000000 + id).toISOString(), ...change,
}));

test("rows are ready before the search for duplicates", async () => {
  const files = numbered(300);
  files[299].filename = "/tmp/file0(1).txt";
  globalThis.browser = fakeBrowser(files);
  const duplicates = createDuplicateIndex();
  const { entries } = await downloads.readDownloadPage({ duplicates });
  assert.equal(entries.length, 75);
  assert.equal(browser.requests.length, 1);
  assert.equal(entries[0].isDuplicate, false);
  await findOriginals(entries, { duplicates });
  assert.equal(duplicates.label(entries[0]).isDuplicate, true);
});

test("a later read looks up only names it has not seen", async () => {
  const files = numbered(300);
  globalThis.browser = fakeBrowser(files);
  const duplicates = createDuplicateIndex();
  await readDownloadPage({ duplicates });
  files.push({ ...files[0], id: 300, filename: "/tmp/file0(1).txt", startTime: new Date(1700000001000).toISOString() });
  duplicates.applyChanges(new Map([[300, false]]));
  const patterns = [];
  const { search } = browser.downloads;
  browser.downloads.search = (query) => { patterns.push(query.filenameRegex); return search(query); };
  const { entries } = await readDownloadPage({ duplicates });
  assert.equal(entries[0].isDuplicate, true);
  assert.equal(patterns.length, 2);
  assert.ok(!patterns[1].includes("file299"), "looked up a name again");
});

test("removing or changing the first copy finds the next one", async () => {
  const files = numbered(200);
  for (const id of [0, 1, 199]) files[id].filename = `/tmp/report${id ? `(${id})` : ""}.txt`;
  globalThis.browser = fakeBrowser(files);
  const duplicates = createDuplicateIndex();
  assert.equal((await readDownloadPage({ duplicates })).entries[0].isDuplicate, true);
  files.splice(0, 1);
  duplicates.applyChanges(new Map([[0, true]]));
  assert.equal((await readDownloadPage({ duplicates })).entries[0].isDuplicate, true);
  files[0].exists = false;
  duplicates.applyChanges(new Map([[1, false]]));
  assert.equal((await readDownloadPage({ duplicates })).entries[0].isDuplicate, false);
});

test("a slow download that started first becomes the original when it finishes", async () => {
  const files = numbered(200);
  files[0] = { ...files[0], filename: "/tmp/big.txt", state: "in_progress" };
  files[199].filename = "/tmp/big(1).txt";
  globalThis.browser = fakeBrowser(files);
  const duplicates = createDuplicateIndex();
  assert.equal((await readDownloadPage({ duplicates })).entries[0].isDuplicate, false);
  files[0].state = "complete";
  duplicates.applyChanges(new Map([[0, false]]));
  assert.equal((await readDownloadPage({ duplicates })).entries[0].isDuplicate, true);
});

test("an abandoned search cannot store an outdated original", async () => {
  const files = numbered(200);
  files[199].filename = "/tmp/file0(1).txt";
  globalThis.browser = fakeBrowser(files);
  const duplicates = createDuplicateIndex();
  const { entries } = await downloads.readDownloadPage({ duplicates });
  const controller = new AbortController();
  const { search } = browser.downloads;
  browser.downloads.search = async (query) => {
    const result = await search(query);
    controller.abort();
    return result;
  };
  await assert.rejects(findOriginals(entries, { duplicates, signal: controller.signal }), { name: "AbortError" });
  assert.equal(duplicates.isOriginal(0), false);
  browser.downloads.search = search;
  await findOriginals(entries, { duplicates });
  assert.equal(duplicates.isOriginal(0), true);
});

test("an abandoned read cannot bring back an erased original", async () => {
  const files = numbered(2);
  files[1].filename = "/tmp/file0(1).txt";
  globalThis.browser = fakeBrowser(files);
  const duplicates = createDuplicateIndex();
  const controller = new AbortController();
  browser.permissions.contains = async () => { controller.abort(); return false; };
  await assert.rejects(downloads.listDownloads(5, { duplicates, signal: controller.signal }), { name: "AbortError" });
  assert.equal(duplicates.isOriginal(0), false);
});

test("marks a web page that was saved under another file type", async () => {
  globalThis.browser = fakeBrowser([{ ...OLDER, mime: "text/html" }, { ...NEWER, mime: "application/pdf" }]);
  const entries = await listDownloads();
  assert.deepEqual(entries.map(({ name, mayBeWebPage }) => [name, mayBeWebPage]), [["newer.pdf", false], ["older.pdf", true]]);
});

test("a copy that started later never replaces the original", async () => {
  const files = numbered(200);
  files[0].filename = "/tmp/a.txt";
  files[199].filename = "/tmp/a(1).txt";
  globalThis.browser = fakeBrowser(files);
  const duplicates = createDuplicateIndex();
  for (let i = 0; i < 2; i++) {
    const { entries } = await readDownloadPage({ duplicates });
    assert.equal(entries[0].isDuplicate, true);
    assert.equal(duplicates.isOriginal(0), true);
    duplicates.applyChanges(new Map([[199, false]]));
  }
});

test("steps back through files that started at the same moment", async () => {
  globalThis.browser = fakeBrowser([1, 2, 3].map((id) => ({ ...OLDER, id })));
  const seen = [];
  for (let file = null; (file = await getLatestDownload(false, file)); ) seen.push(file.id);
  assert.deepEqual(seen, [3, 2, 1]);
});

test("filters by type, website and day across pages, and still pages through the rest", async () => {
  const kinds = ["pdf", "png", "zip"];
  globalThis.browser = fakeBrowser(Array.from({ length: 300 }, (_, id) => ({
    ...OLDER, id, filename: `/tmp/file${id}.${kinds[id % 3]}`,
    referrer: id % 2 ? "https://www.docs.example/page" : "https://news.example/",
    startTime: new Date(2026, 0, 1 + (id % 10), 12).toISOString(),
  })));

  const images = await readDownloadPage({ query: "type:image" });
  assert.equal(images.entries.length, 75);
  assert.ok(images.entries.every(({ name }) => name.endsWith(".png")));
  const rest = await readDownloadPage({ query: "type:image", cursor: images.next });
  assert.equal(rest.entries.length, 25);
  assert.equal(rest.next, null);

  const { entries } = await readDownloadPage({ query: "file type:pdf,zip site:docs.example after:2026-01-10 before:2026-01-11" });
  assert.ok(entries.length > 0);
  assert.ok(entries.every(({ name, website, startTime }) =>
    !name.endsWith(".png") && website === "docs.example" && new Date(startTime).getDate() === 10));
  assert.equal(entries.length, 20);
});

test("searches the browsing mode it is given, for a page that has none of its own", async () => {
  globalThis.browser = fakeBrowser([OLDER, { ...NEWER, id: 9, incognito: true, filename: "/tmp/private.pdf" }]);
  const page = await downloads.readDownloadPage({ isPrivate: true });
  assert.deepEqual(page.entries.map(({ name }) => name), ["private.pdf"]);
});
