import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const POPUP = new URL("../extension/popup/popup.html", import.meta.url);

async function findModules(url, found = new Set()) {
  const source = await readFile(url, "utf8");
  for (const [, path] of source.matchAll(/from "(.+?)";/g)) {
    const module = new URL(path, url).href;
    if (!found.has(module)) {
      found.add(module);
      await findModules(new URL(module), found);
    }
  }
  return found;
}

// The popup opens faster when the browser can load every file at once.
test("the popup preloads every file it needs, and no others", async () => {
  const html = await readFile(POPUP, "utf8");
  const preloaded = [...html.matchAll(/rel="modulepreload" href="(.+?)"/g)];
  const needed = await findModules(new URL("popup.js", POPUP));

  assert.deepEqual(
    preloaded.map(([, path]) => new URL(path, POPUP).href).sort(),
    [...needed].sort(),
  );
});

test("the popup keeps per-file copying and places preferences inside the popup", async () => {
  const html = await readFile(POPUP, "utf8");
  assert.match(html, /class="copy">Copy path<\/button>/);
  assert.doesNotMatch(html, /id="(?:copy-newest|shortcut|icon-offer)"/);
  const [main] = html.match(/<main[\s\S]+<\/main>/);
  const [preferences] = html.match(/<section id="preferences"[\s\S]+?<\/section>/);
  assert.doesNotMatch(main, /id="format"|Copy path as|Plain path/);
  assert.match(preferences, /<select id="format">/);
  assert.match(html, /aria-controls="preferences"/);
  assert.match(html, /<section id="preferences"[^>]+hidden>/);
  assert.match(html, /href="https:\/\/github.com\/sai-educ\/DownPath\/discussions\/2"/);
});

test("the popup and the full list offer the same path formats", async () => {
  const read = (path) => readFile(new URL("../extension/" + path, import.meta.url), "utf8");
  const options = (html) => html.match(/<select id="format">([\s\S]+?)<\/select>/)[1].replace(/\s+/g, " ");

  assert.equal(options(await read("popup/popup.html")), options(await read("downloads/downloads.html")));
});

test("the popup and the full list have the same rows, selection bar and earlier sessions", async () => {
  const read = (path) => readFile(new URL("../extension/" + path, import.meta.url), "utf8");
  const pages = await Promise.all(["popup/popup.html", "downloads/downloads.html"].map(read));
  const part = (html, pattern) => html.match(pattern)[0].replace(/\s+/g, " ");
  for (const pattern of [
    /<template id="preview-template">[\s\S]+?<\/template>/,
    /<template id="row">[\s\S]+?<\/template>/, /<template id="active-row">[\s\S]+?<\/template>/,
    /<div id="selection" hidden>[\s\S]+?<\/div>/, /<h2 id="earlier-title" hidden>[\s\S]+?<\/ul>/,
  ]) {
    assert.equal(part(pages[0], pattern), part(pages[1], pattern));
  }
  assert.match(pages[0], /<li draggable="true">\s+<div class="mark"><input type="checkbox" class="choose"><\/div>/);
  assert.match(pages[0], /<button id="copy-selected" type="button">Copy paths<\/button>/);
  assert.match(pages[0], /class="pause">Pause<\/button>\s+<button type="button" class="cancel">Cancel/);
  assert.match(pages[0], /<button id="more-settings"/);
});

test("the address bar keyword needs no new permission", async () => {
  const manifest = JSON.parse(await readFile(new URL("../extension/manifest.json", import.meta.url), "utf8"));
  assert.deepEqual(manifest.omnibox, { keyword: "dp" });
});
