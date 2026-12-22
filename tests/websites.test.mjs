import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";

import { findMissingIcons, forgetWebsite, getWebsiteName, loadWebsites, rememberWebsite } from "../extension/lib/websites.js";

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
    storage: { session: {
      get: async () => stored,
      set: async (values) => { stored = { ...stored, ...values }; },
      remove: async (keys) => keys.forEach((key) => delete stored[key]),
    } },
    tabs: { query: async ({ active }) => (active ? tabs.filter((tab) => tab.active) : tabs) },
  };
});

afterEach(() => {
  delete globalThis.browser;
  delete globalThis.Image;
  delete globalThis.document;
});

test("does not associate the active tab with an unknown source", async () => {
  await rememberWebsite({ id: 7, url: "blob:moz-extension://abc/123" });

  assert.deepEqual(stored, {});
});

test("uses the page that linked to the file, even in another tab", async () => {
  await rememberWebsite({ id: 8, url: "https://cdn.example/a.zip", referrer: "https://files.example/other" });

  assert.equal((await loadWebsites(["files.example"])).get("files.example"), OTHER_ICON);
});

test("uses the page that made the file, even when another tab is active", async () => {
  await rememberWebsite({ id: 8, url: "blob:https://files.example/0a1b" });

  assert.equal((await loadWebsites(["files.example"])).get("files.example"), OTHER_ICON);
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

  assert.equal((await loadWebsites(["news.example"])).get("news.example"), ICON);
});

test("uses the page itself when you save a page, not the page that led to it", async () => {
  await rememberWebsite({ id: 7, filename: "/page.html", url: ACTIVE.url, referrer: "https://files.example/list" });

  assert.equal((await loadWebsites(["news.example"])).get("news.example"), ICON);
});

test("never takes an icon from a private tab", async () => {
  tabs = [{ ...ACTIVE, incognito: true }];

  await rememberWebsite({ id: 7, url: "https://news.example/a.pdf" });

  assert.deepEqual(stored, {});
});

// Stands in for the browser's own image tools.
function fakeImageTools({ isReadable }) {
  globalThis.Image = class {
    async decode() {
      if (!isReadable) {
        throw new Error("Not an image");
      }
    }
  };
  globalThis.document = {
    createElement: () => ({
      getContext: () => ({ drawImage() {} }),
      toDataURL: () => "data:image/png;base64,SMALL",
    }),
  };
}

for (const [isReadable, icon] of [[true, "data:image/png;base64,SMALL"], [false, ""]]) {
  test(`makes a very large icon smaller, or skips it: ${isReadable}`, async () => {
    fakeImageTools({ isReadable });
    tabs = [{ ...ACTIVE, favIconUrl: `data:image/png;base64,${"A".repeat(100_000)}` }];

    await rememberWebsite({ id: 7, url: "https://news.example/a.pdf" });

    assert.equal((await loadWebsites(["news.example"])).get("news.example"), icon);
  });
}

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

    assert.deepEqual(stored, {});
  });
}

// Firefox gives PDF tabs a symbol of its own.
const PDF_TAB = {
  url: "https://news.example/paper.pdf",
  favIconUrl: "chrome://global/skin/icons/pdf.svg",
  active: true,
};

test("uses another tab's icon when a file is saved from a PDF tab", async () => {
  tabs = [PDF_TAB, { ...ACTIVE, active: false }];

  await rememberWebsite({ id: 7, url: PDF_TAB.url, referrer: PDF_TAB.url });

  assert.equal((await loadWebsites(["news.example"])).get("news.example"), ICON);
});

test("does not borrow a parent domain icon for a different host", async () => {
  tabs = [
    { ...PDF_TAB, url: "https://pdf.news.example/paper.pdf" },
    { ...BACKGROUND, url: "https://othernews.example/" },
    { ...ACTIVE, active: false },
  ];

  await rememberWebsite({ id: 7, url: "https://pdf.news.example/paper.pdf" });

  assert.deepEqual(stored, {});
});

const EARLIER = { id: 3, website: "news.example", websiteIcon: "", isPrivate: false };

test("finds icons for earlier files whose website is open", async () => {
  await findMissingIcons([EARLIER, { ...EARLIER, id: 4, website: "closed.example" }]);

  assert.equal((await loadWebsites(["news.example"])).get("news.example"), ICON);
});

test("leaves files alone that have an icon, no website or came from a private window", async () => {
  await findMissingIcons([
    { ...EARLIER, websiteIcon: OTHER_ICON },
    { ...EARLIER, website: "" },
    { ...EARLIER, isPrivate: true },
  ]);

  assert.deepEqual(stored, {});
});

test("does not look for earlier files' icons until they are allowed", async () => {
  isAllowed = false;

  await findMissingIcons([EARLIER]);

  assert.deepEqual(stored, {});
});

test("never takes an earlier file's icon from a private tab", async () => {
  tabs = [{ ...ACTIVE, incognito: true }];

  await findMissingIcons([EARLIER]);

  assert.deepEqual(stored, {});
});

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

test("permission removal invalidates a pending icon lookup even after a new grant", async () => {
  const { forgetAllWebsites } = await import("../extension/lib/websites.js");
  const pending = Promise.withResolvers();
  const started = Promise.withResolvers();
  browser.storage.session.clear = async () => { stored = {}; };
  browser.tabs.query = () => { started.resolve(); return pending.promise; };
  const work = findMissingIcons([EARLIER]);
  await started.promise;
  isAllowed = false;
  await forgetAllWebsites();
  isAllowed = true;
  pending.resolve([ACTIVE]);
  await work;
  assert.deepEqual(stored, {});
});

test("200 files from one site store only one embedded icon", async () => {
  await findMissingIcons(Array.from({ length: 200 }, (_, id) => ({ ...EARLIER, id })));
  assert.equal(JSON.stringify(stored).split(ICON).length - 1, 1);
});

test("removing the last download evicts its shared icon", async () => {
  await findMissingIcons([EARLIER, { ...EARLIER, id: 4 }]);
  await forgetWebsite(3);
  assert.equal((await loadWebsites(["news.example"])).get("news.example"), ICON);
  await forgetWebsite(4);
  assert.equal((await loadWebsites(["news.example"])).get("news.example"), "");
});

test("a revoked grant immediately hides still-cached icons", async () => {
  await findMissingIcons([EARLIER]);
  isAllowed = false;
  assert.equal((await loadWebsites(["news.example"])).size, 0);
});

test("the cache evicts old sites at its budget", async () => {
  tabs = Array.from({ length: 80 }, (_, id) => ({ ...ACTIVE, url: "https://s" + id + ".example" }));
  for (const [id, tab] of tabs.entries()) await rememberWebsite({ id, url: tab.url });
  const icons = await loadWebsites(tabs.map(tab => new URL(tab.url).hostname));
  assert.equal([...icons.values()].filter(Boolean).length, 64);
  assert.equal(icons.get("s79.example"), ICON);
  assert.equal(icons.get("s0.example"), "");
});

test("erasing an entry during an icon lookup cancels only its own reference", async () => {
  const pending = Promise.withResolvers();
  const started = Promise.withResolvers();
  browser.tabs.query = () => { started.resolve(); return pending.promise; };
  const work = findMissingIcons([EARLIER, { ...EARLIER, id: 42 }]);
  await started.promise;
  await forgetWebsite(EARLIER.id);
  pending.resolve([ACTIVE]);
  await work;
  assert.deepEqual(stored.references, [[42, "news.example"]]);
  await forgetWebsite(42);
  assert.equal(stored["icon:news.example"], undefined);
});

test("a burst of downloads shares one tab scan and cache update", async (t) => {
  const query = t.mock.method(browser.tabs, "query");
  const set = t.mock.method(browser.storage.session, "set");
  await Promise.all(Array.from({ length: 100 }, (_, id) =>
    rememberWebsite({ id, url: "https://news.example/report.pdf" }),
  ));
  assert.equal(query.mock.callCount(), 1);
  assert.equal(set.mock.callCount(), 1);
  assert.equal(stored.references.length, 100);
});
