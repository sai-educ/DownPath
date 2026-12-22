import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  hideIconOffer,
  isIconOfferHidden,
  loadPathFormat,
  loadView,
  savePathFormat,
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

test("falls back to plain when the stored format is not valid", async () => {
  globalThis.browser = fakeBrowser({ pathFormat: "xml" });

  assert.equal(await loadPathFormat(), "plain");
});

test("falls back to plain when settings cannot be read", async (t) => {
  t.mock.method(console, "error", () => {});
  globalThis.browser = {
    storage: { local: { get: async () => { throw new Error("storage is broken"); } } },
  };

  assert.equal(await loadPathFormat(), "plain");
});

const DEFAULT_VIEW = {
  width: "standard",
  layout: "comfortable",
  showDates: true,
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

test("offers website icons until the offer is hidden", async () => {
  globalThis.browser = fakeBrowser();
  assert.equal(await isIconOfferHidden(), false);

  await hideIconOffer();

  assert.equal(await isIconOfferHidden(), true);
});
