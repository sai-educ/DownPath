// Loaded only in the temporary benchmark copy as downloads/downloads.js.
import { startDownloadList } from "../lib/download-list.js";
import { listDownloads, readDownloadPage, getLatestDownload } from "../lib/downloads.js";

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const file = (filename, contents, incognito = false) => browser.downloads.download({
  filename, incognito, url: URL.createObjectURL(new Blob([contents], { type: "text/plain" })),
});

async function until(condition, label) {
  for (let i = 0; i < 400; i++) {
    if (await condition()) return;
    await delay(25);
  }
  throw new Error("Timed out waiting for " + label);
}

async function run() {
  await browser.windows.create({ incognito: true, url: "about:blank", focused: false });
  const original = await file("report.txt", "regular");
  for (let i = 1; i < 159; i += 8) {
    const group = [];
    for (let j = i; j < Math.min(i + 8, 159); j++) group.push(file("sample-" + j + ".txt", "regular"));
    await Promise.all(group);
  }
  await delay(30);
  const copy = await file("report(1).txt", "regular");
  await delay(30);
  for (let i = 0; i < 8; i++) await file("private-" + i + ".txt", "private", true);
  await until(async () => (await browser.downloads.search({ state: "complete" })).length >= 168, "downloads");
  const records = await browser.downloads.search({ state: "complete" });
  const regular = records.filter(r => !r.incognito).length;
  const privateCount = records.filter(r => r.incognito).length;
  const timings = [];
  for (let i = 0; i < 7; i++) {
    const start = performance.now();
    const latest = await getLatestDownload(false);
    if (latest?.name !== "report(1).txt") throw new Error("wrong regular shortcut");
    if (!(await getLatestDownload(true))?.name.startsWith("private-")) throw new Error("wrong private shortcut");
    timings.push(performance.now() - start);
  }
  const t = performance.now();
  const popup = await listDownloads(5);
  const popupMs = performance.now() - t;
  if (popup.some(row => row.name.startsWith("private-"))) throw new Error("private row in popup");
  const ids = new Set();
  let cursor = null;
  let pages = 0;
  do {
    const page = await readDownloadPage({ cursor });
    for (const row of page.entries) {
      if (row.isPrivate || ids.has(row.id)) throw new Error("incorrect page");
      ids.add(row.id);
    }
    cursor = page.next;
    if (++pages > 4) throw new Error("paging failed to terminate");
  } while (cursor);
  if (ids.size !== regular) throw new Error("missing page entries " + ids.size);
  const start = performance.now();
  await startDownloadList();
  const listMs = performance.now() - start;
  const list = document.querySelector("#list");
  let maxRendered = list.children.length;
  for (const index of [75, 150]) {
    document.querySelector("#load-more").click();
    await until(() => !!list.querySelector('[data-index="' + index + '"]'), "row " + index);
    maxRendered = Math.max(maxRendered, list.children.length);
  }
  await browser.downloads.erase({ id: original });
  const live = await file("live.txt", "regular");
  window.scrollTo(0, 0);
  await until(() => list.querySelector('[data-id="' + live + '"]') &&
    list.querySelector('[data-id="' + copy + '"] .duplicate')?.hidden, "live update after erasure");
  if (list.firstElementChild.getAttribute("aria-setsize") !== String(regular)) {
    throw new Error("live refresh lost loaded pages");
  }
  const search = document.querySelector("#search");
  search.value = "sample-1.txt";
  const searchStart = performance.now();
  search.dispatchEvent(new Event("input"));
  await until(() => list.children.length === 1 && list.querySelector(".name").textContent === search.value, "search");
  return { regular, private: privateCount, pages, maxRendered, matches: list.children.length,
    popup: popup.length, duplicate: popup[0].isDuplicate, popupMs, listMs,
    shortcutPairMedianMs: timings.sort((a,b) => a-b)[3], searchWithDebounceMs: performance.now() - searchStart };
}

run().catch(error => ({ error: String(error) + " " + error.stack }))
  .then(result => file("result.json", JSON.stringify(result)));
