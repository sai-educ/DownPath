// Run a temporary copy of the extension against the browser's real Downloads
// API. The fixture, profile, and downloaded files live in one disposable dir.
import assert from "node:assert/strict";
import { access, appendFile, cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import puppeteer from "puppeteer-core";

const root = new URL("../", import.meta.url);
const defaults = {
  firefox: "/Applications/Firefox.app/Contents/MacOS/firefox",
  zen: "/Applications/Zen.app/Contents/MacOS/zen",
};
const targets = process.argv.slice(2);

// Sends a file in small parts, so that there is time to watch it arrive. With
// "resumable", a download can be paused and continue from where it stopped.
const PART = Buffer.alloc(64 * 1024);
const PART_DELAY_MS = 100;
function sendSlowly({ url, headers }, response) {
  const { searchParams } = new URL(url, "http://localhost");
  const size = Number(searchParams.get("parts")) * PART.length;
  const isResumable = searchParams.has("resumable");
  const start = isResumable ? Number(/^bytes=(\d+)-$/.exec(headers.range ?? "")?.[1] ?? 0) : 0;
  response.writeHead(start ? 206 : 200, {
    "content-type": "application/octet-stream",
    ...(searchParams.has("sized") && { "content-length": size - start }),
    ...(isResumable && { "accept-ranges": "bytes", etag: '"benchmark"' }),
    ...(start && { "content-range": `bytes ${start}-${size - 1}/${size}` }),
  });
  let sent = start;
  const timer = setInterval(() => {
    response.write(PART.subarray(0, Math.min(PART.length, size - sent)));
    sent += PART.length;
    if (sent < size) return;
    clearInterval(timer);
    response.end();
  }, PART_DELAY_MS);
  response.on("close", () => clearInterval(timer));
}

for (const target of targets.length ? targets : Object.keys(defaults)) {
  assert.ok(Object.hasOwn(defaults, target), "Choose firefox or zen");
  const dir = await mkdtemp(join(tmpdir(), "downpath-benchmark-"));
  const source = join(dir, "extension");
  const files = join(dir, "downloads");
  let browser;
  const server = createServer(sendSlowly);
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    await mkdir(files);
    await cp(new URL("extension/", root), source, { recursive: true });
    await appendFile(join(source, "background.js"), `
const setIcon = browser.action.setIcon.bind(browser.action);
browser.action.setIcon = async (details) => {
  await setIcon(details);
  await browser.storage.session.set({["icon:" + Date.now() + ":" + details.windowId]: details.path ?? "normal"});
};
// Keep the system clipboard as it is, and let the test page see what was copied.
navigator.clipboard.writeText = async (text) => { await browser.storage.session.set({ "test-copied": text }); };
if (await browser.extension.isAllowedIncognitoAccess()) {
  await browser.tabs.create({url: browser.runtime.getURL("downloads/downloads.html")});
}
`);
    const fixture = await readFile(new URL("scripts/fixture.js", root), "utf8");
    await writeFile(join(source, "downloads/downloads.js"),
      fixture.replace("SLOW_SERVER", `http://127.0.0.1:${server.address().port}/`));
    browser = await puppeteer.launch({
      browser: "firefox", headless: true, timeout: 30000, args: ["-no-remote"],
      executablePath: process.env[target.toUpperCase() + "_BIN"] || defaults[target],
      userDataDir: join(dir, "profile"),
      extraPrefsFirefox: {
        "browser.download.folderList": 2, "browser.download.dir": files,
        "browser.download.useDownloadDir": true, "browser.download.alwaysOpenPanel": false,
      },
    });
    await browser.connection.send("webExtension.install", {
      extensionData: { type: "path", path: source }, "moz:allowPrivateBrowsing": true,
    });
    let report;
    for (let i = 0; i < 450; i++) {
      await wait(200);
      const text = await readFile(join(files, "result.json"), "utf8").catch(() => "");
      if (text) { report = JSON.parse(text); break; }
    }
    assert.ok(report, target + " benchmark timed out");
    if (report.error) throw new Error(report.error);
    console.log(target, await browser.version(), report);
    assert.equal(report.regular, 160);
    assert.equal(report.private, 8);
    assert.equal(report.popup, 6);
    assert.equal(report.duplicate, true);
    assert.equal(report.pages, 3);
    assert.ok(report.maxRendered <= 75);
    assert.equal(report.matches, 1);
    assert.ok(report.batchUpdates >= 3, "the list did not keep up with a batch of downloads");
    // Clean up deletes the later copy from disk, and never the first download.
    await access(join(files, "tidy.txt"));
    await assert.rejects(access(join(files, "tidy(1).txt")), "the duplicate copy is still on disk");
  } finally {
    await browser?.close();
    server.close();
    server.closeAllConnections();
    await rm(dir, { recursive: true, force: true });
  }
}
