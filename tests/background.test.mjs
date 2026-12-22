import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

const PDF = { id: 1, url: "https://a.example/a.pdf", filename: "/tmp/a b.pdf", startTime: "2026-01-01", state: "complete", exists: true };

let runCommand;
let startDownload;
let rememberedIcons;
let eraseDownload;
let removePermission;
let forgotten;
let savedSettings;
let announced;
let downloads;
let copied;
let badge;
let canCopy;

globalThis.browser = {
  action: {
    setBadgeBackgroundColor: async () => {},
    setBadgeTextColor: async () => {},
    setBadgeText: async ({ text }) => { badge = text; },
  },
  commands: { onCommand: { addListener: (listener) => { runCommand = listener; } } },
  downloads: {
    search: async () => downloads,
    onCreated: { addListener: (listener) => { startDownload = listener; } },
    onErased: { addListener: (listener) => { eraseDownload = listener; } },
  },
  permissions: {
    contains: async () => true,
    onRemoved: { addListener: (listener) => { removePermission = listener; } },
  },
  runtime: { sendMessage: async (message) => { announced = message; } },
  storage: {
    local: {
      get: async () => ({ pathFormat: "quoted" }),
      set: async (values) => { savedSettings = values; },
    },
    session: {
      set: async (values) => { rememberedIcons = values; },
      remove: async (key) => { forgotten = key; },
      clear: async () => { forgotten = "everything"; },
    },
  },
  tabs: { query: async () => [{ url: "https://a.example/", favIconUrl: "data:image/png;base64,AAAA" }] },
};
Object.defineProperty(globalThis, "navigator", {
  value: {
    clipboard: {
      writeText: async (text) => {
        if (!canCopy) {
          throw new Error("clipboard is blocked");
        }
        copied = text;
      },
    },
  },
});
mock.method(console, "error", () => {});
mock.timers.enable({ apis: ["setTimeout"] });
await import("../extension/background.js");

beforeEach(() => {
  mock.timers.tick(10_000); // Let any badge from the previous test clear.
  downloads = [PDF];
  copied = null;
  badge = "";
  canCopy = true;
});

test("the shortcut copies the newest path in the saved format", async () => {
  await runCommand("copy-latest-path");

  assert.equal(copied, "'/tmp/a b.pdf'");
  assert.equal(badge, "✓");
});

test("the shortcut shows ! when there are no downloads", async () => {
  downloads = [];

  await runCommand("copy-latest-path");

  assert.equal(copied, null);
  assert.equal(badge, "!");
});

test("the shortcut shows ! when copying fails", async () => {
  canCopy = false;

  await runCommand("copy-latest-path");

  assert.equal(badge, "!");
});

test("pressing the shortcut again keeps the badge up for its full time", async () => {
  await runCommand("copy-latest-path");
  mock.timers.tick(1500);
  await runCommand("copy-latest-path");
  mock.timers.tick(1500);
  assert.equal(badge, "✓");

  mock.timers.tick(500);
  assert.equal(badge, "");
});

test("ignores commands it does not know", async () => {
  await runCommand("something-else");

  assert.equal(copied, null);
  assert.equal(badge, "");
});

test("remembers the website icon when a download starts", async () => {
  await startDownload({ id: 4, url: "https://a.example/file.md" });

  assert.deepEqual(rememberedIcons, { 4: { name: "a.example", icon: "data:image/png;base64,AAAA" } });
});

test("forgets a website icon when its download leaves the list", async () => {
  await eraseDownload(4);

  assert.equal(forgotten, "4");
});

test("forgets every website icon, and stops offering them, when access to tabs is removed", async () => {
  await removePermission({ permissions: ["tabs"], origins: [] });

  assert.equal(forgotten, "everything");
  assert.deepEqual(savedSettings, { isIconOfferHidden: true });
});

test("tells an open popup what happened, so it does not copy a second time", async () => {
  await runCommand("copy-latest-path");
  assert.deepEqual(announced, { outcome: "copied", name: "a b.pdf" });

  downloads = [];
  await runCommand("copy-latest-path");
  assert.deepEqual(announced, { outcome: "empty", name: "" });

  downloads = [PDF];
  canCopy = false;
  await runCommand("copy-latest-path");
  assert.deepEqual(announced, { outcome: "failed", name: "a b.pdf" });
});

test("still copies when no popup is open to listen", async (t) => {
  t.mock.method(browser.runtime, "sendMessage", async () => {
    throw new Error("Could not establish connection. Receiving end does not exist.");
  });

  await runCommand("copy-latest-path");

  assert.equal(badge, "✓");
});
