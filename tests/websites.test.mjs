import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";

import { getWebsiteName, rememberWebsite } from "../extension/lib/websites.js";

const ICON = "data:image/png;base64,AAAA";
const OTHER_ICON = "data:image/png;base64,BBBB";
const ACTIVE = { url: "https://news.example/story", favIconUrl: ICON, active: true };
const BACKGROUND = { url: "https://files.example/list", favIconUrl: OTHER_ICON, active: false };

let stored;
let tabs;
let isAllowed;

beforeEach(() => {
  stored = {};
  tabs = [BACKGROUND, ACTIVE];
  isAllowed = true;
  globalThis.browser = {
    permissions: { contains: async () => isAllowed },
    storage: { session: { set: async (values) => { stored = { ...stored, ...values }; } } },
    tabs: { query: async ({ active }) => (active ? tabs.filter((tab) => tab.active) : tabs) },
  };
});

afterEach(() => {
  delete globalThis.browser;
});

test("uses the page you are on when a file has no source page", async () => {
  await rememberWebsite({ id: 7, url: "blob:moz-extension://abc/123" });

  assert.deepEqual(stored, { 7: { name: "news.example", icon: ICON } });
});

test("uses the page that linked to the file, even in another tab", async () => {
  await rememberWebsite({ id: 8, url: "https://cdn.example/a.zip", referrer: "https://files.example/other" });

  assert.deepEqual(stored, { 8: { name: "files.example", icon: OTHER_ICON } });
});

test("uses the page that made the file, even when another tab is active", async () => {
  await rememberWebsite({ id: 8, url: "blob:https://files.example/0a1b" });

  assert.deepEqual(stored, { 8: { name: "files.example", icon: OTHER_ICON } });
});

test("stores nothing when the page that linked to the file is closed", async () => {
  await rememberWebsite({ id: 9, url: "https://cdn.example/a.zip", referrer: "https://closed.example/" });

  assert.deepEqual(stored, {});
});

test("stores nothing until website icons are allowed", async () => {
  isAllowed = false;

  await rememberWebsite({ id: 7, url: "https://news.example/a.pdf" });

  assert.deepEqual(stored, {});
});

test("does not blame the active tab for a file opened from its own address", async () => {
  await rememberWebsite({ id: 7, url: "https://elsewhere.example/a.zip" });

  assert.deepEqual(stored, {});
});

test("prefers the active tab when several tabs share an address", async () => {
  tabs = [{ ...ACTIVE, active: false, favIconUrl: OTHER_ICON }, ACTIVE];

  await rememberWebsite({ id: 7, url: "https://cdn.example/a.zip", referrer: "https://news.example/" });

  assert.deepEqual(stored, { 7: { name: "news.example", icon: ICON } });
});

test("uses the page itself when you save a page, not the page that led to it", async () => {
  await rememberWebsite({ id: 7, url: ACTIVE.url, referrer: "https://files.example/list" });

  assert.deepEqual(stored, { 7: { name: "news.example", icon: ICON } });
});

test("never takes an icon from a private tab", async () => {
  tabs = [{ ...ACTIVE, incognito: true }];

  await rememberWebsite({ id: 7, url: "https://news.example/a.pdf" });

  assert.deepEqual(stored, {});
});

test("skips very large icons, because browsers limit this storage", async () => {
  tabs = [{ ...ACTIVE, favIconUrl: `data:image/png;base64,${"A".repeat(100_000)}` }];

  await rememberWebsite({ id: 7, url: "https://news.example/a.pdf" });

  assert.deepEqual(stored, { 7: { name: "news.example", icon: "" } });
});

test("stores nothing when the active tab is not a website", async () => {
  tabs = [{ ...ACTIVE, url: "about:addons" }];

  await rememberWebsite({ id: 7, url: "blob:moz-extension://abc/123" });

  assert.deepEqual(stored, {});
});

test("stores nothing for downloads from private windows", async () => {
  await rememberWebsite({ id: 7, url: "https://news.example/a.pdf", incognito: true });

  assert.deepEqual(stored, {});
});

for (const favIconUrl of [undefined, "https://news.example/favicon.ico", "chrome://branding/icon.png"]) {
  test(`never keeps an icon that must be fetched: ${favIconUrl}`, async () => {
    tabs = [{ ...ACTIVE, favIconUrl }];

    await rememberWebsite({ id: 7, url: "https://news.example/a.pdf" });

    assert.deepEqual(stored, { 7: { name: "news.example", icon: "" } });
  });
}

test("names the website from the download itself, without access to tabs", () => {
  const page = "https://www.news.example/story";

  assert.equal(getWebsiteName({ filename: "/a.pdf", url: "https://cdn.example/a", referrer: page }), "news.example");
  assert.equal(getWebsiteName({ filename: "/a.pdf", url: "https://cdn.example/a" }), "cdn.example");
  assert.equal(getWebsiteName({ filename: "/a.pdf", url: "blob:https://app.example/1" }), "app.example");
  assert.equal(getWebsiteName({ filename: "/a.html", url: page, referrer: "https://search.example/" }), "news.example");
});

test("names no website for files that another extension or a page address made", () => {
  assert.equal(getWebsiteName({ filename: "/a.md", url: "blob:moz-extension://abc/123" }), "");
  assert.equal(getWebsiteName({ filename: "/a.md", url: "data:text/plain,hi" }), "");
});
