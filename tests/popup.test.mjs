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
