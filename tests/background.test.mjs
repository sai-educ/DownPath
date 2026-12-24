import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

const PDF = { id: 1, url: "https://a.example/a.pdf", filename: "/tmp/a b.pdf", startTime: "2026-01-01", state: "complete", exists: true, incognito: false };
const REGULAR_TAB = { windowId: 1, incognito: false };
const PRIVATE_TAB = { windowId: 2, incognito: true };
const PRIVATE_PDF = { ...PDF, id: 2, filename: "/tmp/private.pdf", incognito: true };

let onCommand;
let receiveMessage;
const runCommand = (command, tab = REGULAR_TAB) => onCommand(command, tab);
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
let badgeWindow;
let canCopy;

globalThis.browser = {
  extension: { inIncognitoContext: false },
  action: {
    setBadgeBackgroundColor: async () => {},
    setBadgeTextColor: async () => {},
    setBadgeText: async ({ text, windowId }) => { badge = text; badgeWindow = windowId; },
  },
  commands: { onCommand: { addListener: (listener) => { onCommand = listener; } } },
  downloads: {
    search: async ({ limit, orderBy }) => downloads
      .toSorted((a, b) => (a.incognito - b.incognito) * (orderBy[0] === "-incognito" ? -1 : 1))
      .slice(0, limit),
    onCreated: { addListener: (listener) => { startDownload = listener; } },
    onErased: { addListener: (listener) => { eraseDownload = listener; } },
  },
  permissions: {
    contains: async () => true,
    onRemoved: { addListener: (listener) => { removePermission = listener; } },
  },
  runtime: { onMessage: { addListener(fn) { receiveMessage = fn; } }, sendMessage: async (message) => { announced = message; } },
  storage: {
    local: {
      get: async () => ({ pathFormat: "posix" }),
      set: async (values) => { savedSettings = values; },
    },
    session: {
      get: async () => rememberedIcons ?? {},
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
  rememberedIcons = {};
  copied = null;
  announced = null;
  badge = "";
  canCopy = true;
});

test("the shortcut copies the newest path in the saved format", async () => {
  await runCommand("copy-latest-path");

  assert.equal(copied, "'/tmp/a b.pdf'");
  assert.equal(badge, "✓");
});

test("the shortcut uses the triggering tab's mode and keeps filenames out of broadcasts", async () => {
  downloads = [PRIVATE_PDF, PDF];
  await runCommand("copy-latest-path");
  assert.equal(copied, "'/tmp/a b.pdf'");
  assert.equal(badgeWindow, REGULAR_TAB.windowId);

  downloads = [PDF, PRIVATE_PDF];
  await runCommand("copy-latest-path", PRIVATE_TAB);
  assert.equal(copied, "'/tmp/private.pdf'");
  assert.equal(badgeWindow, PRIVATE_TAB.windowId);
  assert.deepEqual(announced, { outcome: "copied", windowId: PRIVATE_TAB.windowId });
});

test("the shortcut never copies across modes or guesses when the tab is missing", async () => {
  await runCommand("copy-latest-path", PRIVATE_TAB);
  assert.equal(copied, null);
  assert.equal(badge, "!");
  await onCommand("copy-latest-path");
  assert.equal(copied, null);
  downloads = [PRIVATE_PDF];
  await runCommand("copy-latest-path");
  assert.equal(copied, null);
  assert.equal(badge, "!");
});

test("the shortcut leaves the clipboard alone for missing files and unsafe shell paths", async () => {
  downloads = [{ ...PDF, exists: false }];
  await runCommand("copy-latest-path");
  assert.equal(copied, null);
  assert.equal(announced.outcome, "empty");
  downloads = [{ ...PDF, filename: "/tmp/line\nbreak.txt" }];
  await runCommand("copy-latest-path");
  assert.equal(copied, null);
  assert.equal(announced.outcome, "unsafe");
});

test("a settings failure preserves the clipboard instead of guessing a format", async (t) => {
  copied = "previous text";
  t.mock.method(browser.storage.local, "get", async () => { throw new Error("unavailable"); });
  await runCommand("copy-latest-path");
  assert.equal(copied, "previous text");
  assert.equal(badge, "!");
  assert.equal(announced.outcome, "format-unavailable");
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
  const work = startDownload({ id: 4, url: "https://a.example/file.md" });
  mock.timers.tick(25);
  await work;

  assert.equal(rememberedIcons["icon:a.example"], "data:image/png;base64,AAAA");
});

test("forgets a website icon when its download leaves the list", async () => {
  const work = startDownload({ id: 4, url: "https://a.example/file.md" });
  mock.timers.tick(25);
  await work;
  await eraseDownload(4);

  assert.deepEqual(forgotten, ["icon:a.example"]);
});

test("forgets every website icon, and stops offering them, when access to tabs is removed", async () => {
  rememberedIcons = { references: [], "icon:a.example": "icon", "preview:regular": 1 };
  await removePermission({ permissions: ["tabs"], origins: [] });

  assert.deepEqual(forgotten, ["references", "icon:a.example"]);
  assert.deepEqual(savedSettings, { isIconOfferHidden: true });
});

test("tells an open popup what happened, so it does not copy a second time", async () => {
  await runCommand("copy-latest-path");
  assert.deepEqual(announced, { outcome: "copied", windowId: REGULAR_TAB.windowId });

  downloads = [];
  await runCommand("copy-latest-path");
  assert.deepEqual(announced, { outcome: "empty", windowId: REGULAR_TAB.windowId });

  downloads = [PDF];
  canCopy = false;
  await runCommand("copy-latest-path");
  assert.deepEqual(announced, { outcome: "failed", windowId: REGULAR_TAB.windowId });
});

test("still copies when no popup is open to listen", async (t) => {
  t.mock.method(browser.runtime, "sendMessage", async () => {
    throw new Error("Could not establish connection. Receiving end does not exist.");
  });

  await runCommand("copy-latest-path");

  assert.equal(badge, "✓");
});

test("an icon request sent before erasure cannot be replayed after delivery is delayed", async () => {
  const sender = { tab: { incognito: false } };
  const token = await receiveMessage({ type: "icon-generation" }, sender);
  await eraseDownload(4);
  const work = receiveMessage({
    type: "find-icons", token, entries: [{ id: 4, website: "a.example" }],
  }, sender);
  mock.timers.tick(25);
  await work;
  assert.deepEqual(rememberedIcons, {});
});

test("only current regular-view requests can populate icons after permission changes", async () => {
  const tokenRequest = { type: "icon-generation" };
  const sender = { tab: REGULAR_TAB };
  const token = await receiveMessage(tokenRequest, sender);
  const entries = [{ id: 22, website: "a.example" }];
  await removePermission({ permissions: ["tabs"] });
  const current = await receiveMessage(tokenRequest, sender);
  assert.notEqual(current, token);
  assert.equal(receiveMessage(tokenRequest, { tab: PRIVATE_TAB }), undefined);
  assert.equal(receiveMessage({ type: "find-icons", token, entries }, sender), undefined);
  const work = receiveMessage({ type: "find-icons", token: current, entries }, sender);
  mock.timers.tick(25);
  await work;
  assert.deepEqual(rememberedIcons.references, [[22, "a.example"]]);
});
