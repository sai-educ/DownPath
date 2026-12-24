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
  assert.doesNotMatch(html, /id="(?:format|copy-newest|shortcut|icon-offer)"|Copy path as|Plain path/);
  assert.match(html, /aria-controls="preferences"/);
  assert.match(html, /<section id="preferences"[^>]+hidden>/);
  assert.match(html, /href="https:\/\/github.com\/sai-educ\/DownPath\/discussions\/2"/);
});
