import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  loadBehavior,
  loadCopyFormats,
  loadPathFormat,
  loadTemplates,
  loadTypeFormats,
  saveBehavior,
  saveTypeFormats,
  loadView,
  savePathFormat,
  saveTemplates,
  saveView,
} from "../extension/lib/settings.js";

function fakeBrowser(initial = {}) {
  const stored = new Map(Object.entries(initial));
  return {
    storage: {
      local: {
        get: async (key) => Object.fromEntries(
          [key].flat().filter((k) => stored.has(k)).map((k) => [k, stored.get(k)]),
        ),
        set: async (values) => Object.entries(values).forEach((entry) => stored.set(...entry)),
      },
    },
  };
}

afterEach(() => {
  delete globalThis.browser;
});

test("uses the plain format until another is saved", async () => {
  globalThis.browser = fakeBrowser();

  assert.equal(await loadPathFormat(), "plain");
});

test("remembers the saved format", async () => {
  globalThis.browser = fakeBrowser();

  await savePathFormat("posix");

  assert.equal(await loadPathFormat(), "posix");
});

test("rejects an unrecognized stored format", async () => {
  globalThis.browser = fakeBrowser({ pathFormat: "xml" });

  await assert.rejects(loadPathFormat(), /format/i);
});

test("fails closed when settings cannot be read", async (t) => {
  t.mock.method(console, "error", () => {});
  globalThis.browser = {
    storage: { local: { get: async () => { throw new Error("storage is broken"); } } },
  };

  await assert.rejects(loadPathFormat(), /storage is broken/);
});

const DEFAULT_VIEW = {
  width: "standard",
  layout: "comfortable",
  showDates: true,
  showProgress: true,
  dragged: "path",
};

test("starts with the standard view", async () => {
  globalThis.browser = fakeBrowser();

  assert.deepEqual(await loadView(), DEFAULT_VIEW);
});

test("remembers each view setting without changing the others", async () => {
  globalThis.browser = fakeBrowser();

  await saveView({ layout: "compact" });
  await saveView({ showDates: false });
  await saveView({ dragged: "path" });

  assert.deepEqual(await loadView(), {
    width: "standard",
    layout: "compact",
    showDates: false,
    showProgress: true,
    dragged: "path",
  });
});

test("simultaneous drag and appearance changes both survive", async () => {
  globalThis.browser = fakeBrowser();
  await Promise.all([saveView({ width: "wide" }), saveView({ dragged: "file" })]);
  assert.deepEqual(await loadView(), { ...DEFAULT_VIEW, width: "wide", dragged: "file" });
});

test("migrates legacy quoted preferences to the platform's shell", async () => {
  globalThis.browser = fakeBrowser({ pathFormat: "quoted" });
  browser.runtime = { getPlatformInfo: async () => ({ os: "win" }) };
  assert.equal(await loadPathFormat(), "powershell");
  browser.runtime.getPlatformInfo = async () => ({ os: "mac" });
  assert.equal(await loadPathFormat(), "posix");
});

test("replaces only the view settings that are not valid", async () => {
  globalThis.browser = fakeBrowser({ view: { width: "huge", layout: "compact", showDates: "yes" } });

  assert.deepEqual(await loadView(), { ...DEFAULT_VIEW, layout: "compact" });
});

test("remembers custom formats, and one of them as the path format", async () => {
  globalThis.browser = fakeBrowser();
  assert.deepEqual(await loadTemplates(), []);
  assert.deepEqual(await saveTemplates(["@{path}", "<{url}>"]), { selection: "kept" });
  await savePathFormat("template:@{path}");
  assert.equal(await loadPathFormat(), "template:@{path}");
  assert.deepEqual(await loadTemplates(), ["@{path}", "<{url}>"]);
  await assert.rejects(savePathFormat("template:nothing"), /format/i);
});

test("editing the custom format in use keeps it in use", async () => {
  globalThis.browser = fakeBrowser({ templates: ["a{path}", "b{path}"], pathFormat: "template:b{path}" });
  assert.deepEqual(await saveTemplates(["a{path}", "c{path}"]), { selection: "edited", template: "c{path}" });
  assert.equal(await loadPathFormat(), "template:c{path}");
});

test("removing the custom format in use never falls back to another", async () => {
  for (const next of [[], ["a{path}"], ["x{path}", "y{path}"]]) {
    globalThis.browser = fakeBrowser({ templates: ["a{path}", "b{path}"], pathFormat: "template:b{path}" });
    assert.deepEqual(await saveTemplates(next), { selection: "removed" });
    await assert.rejects(loadPathFormat(), /format/i);
  }
});

test("ignores stored custom formats that are not valid", async () => {
  globalThis.browser = fakeBrowser({ templates: ["@{path}", 7, "nothing"], pathFormat: "template:nothing" });
  assert.deepEqual(await loadTemplates(), ["@{path}"]);
  await assert.rejects(loadPathFormat(), /format/i);
  globalThis.browser = fakeBrowser({ templates: "@{path}" });
  assert.deepEqual(await loadTemplates(), []);
});

test("copying on its own and remembering are off until someone turns them on", async (t) => {
  globalThis.browser = fakeBrowser({ rememberPaths: "yes" });
  assert.deepEqual(await loadBehavior(), { autoCopy: false, rememberPaths: false });
  await saveBehavior({ autoCopy: true });
  assert.deepEqual(await loadBehavior(), { autoCopy: true, rememberPaths: false });

  t.mock.method(console, "error", () => {});
  globalThis.browser = { storage: { local: { get: async () => { throw new Error("storage is broken"); } } } };
  assert.deepEqual(await loadBehavior(), { autoCopy: false, rememberPaths: false }, "unreadable settings turn nothing on");
});

test("keeps the formats for file types, without the stored ones that are not valid", async () => {
  globalThis.browser = fakeBrowser();
  assert.deepEqual(await loadTypeFormats(), []);
  const rule = { types: ["csv"], format: "template:read({quoted})" };
  await saveTypeFormats([rule, { types: ["pdf"], format: "xml" }]);
  assert.deepEqual(await loadTypeFormats(), [rule]);
  assert.deepEqual(await loadCopyFormats(), { pathFormat: "plain", rules: [rule] });
});

test("gives no formats at all when one part cannot be read", async () => {
  globalThis.browser = { storage: { local: { get: async (key) => {
    if (key === "typeFormats") throw new Error("storage is broken");
    return { pathFormat: "posix" };
  } } } };
  await assert.rejects(loadCopyFormats(), /storage is broken/);
});

test("the new built-in formats can be saved", async () => {
  globalThis.browser = fakeBrowser();
  for (const format of ["home", "wsl", "gitbash"]) {
    await savePathFormat(format);
    assert.equal(await loadPathFormat(), format);
  }
});
