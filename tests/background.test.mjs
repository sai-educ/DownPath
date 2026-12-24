import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

const PDF = { id: 1, url: "https://a.example/a.pdf", filename: "/tmp/a b.pdf", startTime: "2026-01-01", state: "complete", exists: true, incognito: false };
const REGULAR_TAB = { windowId: 1, incognito: false };
const PRIVATE_TAB = { windowId: 2, incognito: true };
const PRIVATE_PDF = { ...PDF, id: 2, filename: "/tmp/private.pdf", incognito: true };

let onCommand;
let receiveMessage;
const runCommand = (command, tab = REGULAR_TAB) => onCommand(command, tab);
const forgetSteps = () => mock.timers.tick(3000);
// A second press waits briefly, to see whether the keys are being held down.
async function pressAgain(delay = 300) {
  mock.timers.tick(delay);
  const press = onCommand("copy-latest-path", REGULAR_TAB);
  mock.timers.tick(200);
  await press;
}
let startDownload;
let rememberedIcons;
let eraseDownload;
let removePermission;
let forgotten;
let announced;
let iconWindow;
let downloads;
let copied;
let badge;
let badgeWindow;
let canCopy;
let changeDownload;
let local; // The saved settings.
let session; // What the fake keeps besides the website icons.
let front; // The window in front.
let typeInAddressBar;
let enterInAddressBar;
const localListeners = [];
const sessionListeners = [];
const SESSION_KEYS = ["sessionId", "stops"];

globalThis.browser = {
  extension: { inIncognitoContext: false },
  action: {
    setIcon: async ({ windowId }) => { iconWindow = windowId; },
    setBadgeBackgroundColor: async () => {},
    setBadgeTextColor: async () => {},
    setBadgeText: async ({ text, windowId }) => { badge = text; badgeWindow = windowId; },
  },
  commands: { onCommand: { addListener: (listener) => { onCommand = listener; } } },
  downloads: {
    search: async ({ id, limit = Infinity, orderBy = [], filenameRegex }) => downloads
      .filter((item) => id === undefined || item.id === id)
      .filter((item) => !filenameRegex || new RegExp(filenameRegex, "i").test(item.filename))
      .toSorted((a, b) => (orderBy.length ? (a.incognito - b.incognito) * (orderBy[0] === "-incognito" ? -1 : 1) : 0))
      .slice(0, limit),
    // The first listener remembers websites. The toolbar icon adds its own.
    onCreated: { addListener: (listener) => { startDownload ??= listener; } },
    // The first listener copies and remembers. The toolbar icon adds its own.
    onChanged: { addListener: (listener) => { changeDownload ??= listener; } },
    onErased: { addListener: (listener) => { eraseDownload = listener; } },
  },
  permissions: {
    contains: async () => true,
    onRemoved: { addListener: (listener) => { removePermission = listener; } },
  },
  runtime: { onMessage: { addListener(fn) { receiveMessage = fn; } }, sendMessage: async (message) => { announced = message; } },
  storage: {
    local: {
      get: async () => local,
      set: async (values) => { local = { ...local, ...values }; },
      remove: async (key) => { local = Object.fromEntries(Object.entries(local).filter(([name]) => name !== key)); },
      onChanged: { addListener: (listener) => { localListeners.push(listener); } },
    },
    session: {
      get: async () => ({ ...session, ...rememberedIcons }),
      // Website icons are written whole. The other values each have their key.
      set: async (values) => {
        const own = Object.entries(values).filter(([key]) => SESSION_KEYS.includes(key));
        session = { ...session, ...Object.fromEntries(own) };
        if (own.length < Object.keys(values).length) rememberedIcons = values;
      },
      remove: async (key) => { forgotten = key; },
      clear: async () => { forgotten = "everything"; },
      onChanged: { addListener: (listener) => { sessionListeners.push(listener); } },
    },
  },
  windows: { getAll: async () => [{ id: 5, incognito: false }], getLastFocused: async () => front },
  omnibox: {
    setDefaultSuggestion() {},
    onInputChanged: { addListener: (listener) => { typeInAddressBar ??= listener; } },
    onInputEntered: { addListener: (listener) => { enterInAddressBar ??= listener; } },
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
mock.timers.enable({ apis: ["setTimeout", "Date"] });
local = { pathFormat: "posix" };
session = {};
await import("../extension/background.js");

beforeEach(() => {
  mock.timers.tick(10_000); // Let any badge from the previous test clear.
  downloads = [PDF];
  rememberedIcons = {};
  local = { pathFormat: "posix" };
  session = { sessionId: "this-session" };
  front = { id: 5, incognito: false };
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
  assert.deepEqual(announced, { outcome: "copied", position: 1, windowId: PRIVATE_TAB.windowId });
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
  forgetSteps();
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
  await pressAgain(1500);
  mock.timers.tick(1500);
  assert.equal(badge, "✓");

  mock.timers.tick(500);
  assert.equal(badge, "");
});

const THREE = [3, 2, 1].map((id) => ({
  ...PDF, id, filename: `/tmp/${id}.pdf`, startTime: `2026-01-0${id}`,
}));

test("pressing the shortcut again steps back, and stops at the oldest", async () => {
  downloads = THREE;
  await runCommand("copy-latest-path");
  assert.deepEqual([copied, badge], ["'/tmp/3.pdf'", "✓"]);
  await pressAgain();
  assert.deepEqual([copied, badge], ["'/tmp/2.pdf'", "2"]);
  assert.deepEqual(announced, { outcome: "copied", position: 2, windowId: REGULAR_TAB.windowId });
  await pressAgain();
  assert.deepEqual([copied, badge], ["'/tmp/1.pdf'", "3"]);
  await pressAgain();
  assert.deepEqual([copied, badge], ["'/tmp/1.pdf'", "3"]);
});

test("a pause starts again from the newest", async () => {
  downloads = THREE;
  await runCommand("copy-latest-path");
  await pressAgain();
  forgetSteps();
  await runCommand("copy-latest-path");
  assert.deepEqual([copied, badge], ["'/tmp/3.pdf'", "✓"]);
});

for (const gap of [30, 90, 180]) {
  test(`holding the keys down does not step back when they repeat every ${gap} ms`, async () => {
    downloads = THREE;
    await runCommand("copy-latest-path");
    mock.timers.tick(500); // The usual delay before a key starts to repeat.
    const repeats = [];
    for (let i = 0; i < 20; i++) {
      repeats.push(runCommand("copy-latest-path"));
      mock.timers.tick(gap);
    }
    mock.timers.tick(300);
    await Promise.all(repeats);
    assert.equal(copied, "'/tmp/3.pdf'");
  });
}

test("trying again after a new download finishes copies the new one", async () => {
  downloads = THREE;
  await runCommand("copy-latest-path");
  downloads = [{ ...PDF, id: 4, filename: "/tmp/4.pdf", startTime: "2026-01-04" }, ...THREE];
  await pressAgain();
  assert.deepEqual([copied, badge], ["'/tmp/4.pdf'", "✓"]);
  await pressAgain();
  assert.deepEqual([copied, badge], ["'/tmp/3.pdf'", "2"]);
});

test("stepping goes on when the newest download is removed", async () => {
  downloads = THREE;
  await runCommand("copy-latest-path");
  downloads = THREE.slice(1);
  await pressAgain();
  assert.deepEqual([copied, badge], ["'/tmp/2.pdf'", "2"]);
});

test("an earlier press that found nothing does not cut the next steps short", async () => {
  downloads = [];
  await runCommand("copy-latest-path");
  mock.timers.tick(1500);
  downloads = THREE;
  await runCommand("copy-latest-path");
  await pressAgain(700);
  assert.equal(copied, "'/tmp/2.pdf'");
});

test("a failed step reports the file it tried, and can be tried again", async () => {
  downloads = THREE;
  await runCommand("copy-latest-path");
  canCopy = false;
  await pressAgain();
  assert.deepEqual(announced, { outcome: "failed", position: 2, windowId: REGULAR_TAB.windowId });
  canCopy = true;
  await pressAgain();
  assert.deepEqual([copied, badge], ["'/tmp/2.pdf'", "2"]);
});

test("a second press waits for a slow first copy", async (t) => {
  downloads = THREE;
  const slow = Promise.withResolvers();
  const { search } = browser.downloads;
  let isFirst = true;
  t.mock.method(browser.downloads, "search", async (query) => {
    if (isFirst) {
      isFirst = false;
      await slow.promise;
    }
    return search(query);
  });
  const first = runCommand("copy-latest-path");
  mock.timers.tick(300);
  const second = runCommand("copy-latest-path");
  mock.timers.tick(200);
  slow.resolve();
  await Promise.all([first, second]);
  assert.deepEqual([copied, badge], ["'/tmp/2.pdf'", "2"]);
});

test("each window steps separately", async () => {
  downloads = THREE;
  await runCommand("copy-latest-path");
  await pressAgain();
  await runCommand("copy-latest-path", { windowId: 9, incognito: false });
  assert.deepEqual([copied, badge, badgeWindow], ["'/tmp/3.pdf'", "✓", 9]);
});

test("stepping moves past a path the format cannot hold", async () => {
  downloads = [THREE[0], { ...THREE[1], filename: "/tmp/line\nbreak.pdf" }, THREE[2]];
  await runCommand("copy-latest-path");
  await pressAgain();
  assert.deepEqual([copied, badge], ["'/tmp/3.pdf'", "!"]);
  await pressAgain();
  assert.deepEqual([copied, badge], ["'/tmp/1.pdf'", "3"]);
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

test("forgets website icons and keeps the preview when access to tabs is removed", async () => {
  rememberedIcons = { references: [], "icon:a.example": "icon", "preview:regular": 1 };
  await removePermission({ permissions: ["tabs"], origins: [] });

  assert.deepEqual(forgotten, ["references", "icon:a.example"]);
});

test("tells an open popup what happened, so it does not copy a second time", async () => {
  await runCommand("copy-latest-path");
  assert.deepEqual(announced, { outcome: "copied", position: 1, windowId: REGULAR_TAB.windowId });

  forgetSteps();
  downloads = [];
  await runCommand("copy-latest-path");
  assert.deepEqual(announced, { outcome: "empty", position: 1, windowId: REGULAR_TAB.windowId });

  forgetSteps();
  downloads = [PDF];
  canCopy = false;
  await runCommand("copy-latest-path");
  assert.deepEqual(announced, { outcome: "failed", position: 1, windowId: REGULAR_TAB.windowId });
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

test("keeps the toolbar icon up to date", async () => {
  iconWindow = undefined;
  downloads = [];
  await import("../extension/background.js?icon");
  mock.timers.tick(500);
  await new Promise(setImmediate);
  assert.equal(iconWindow, 5);
});

const finished = (id) => changeDownload({ id, state: { current: "complete" } });

test("copies nothing when a download finishes, until that is turned on", async () => {
  await finished(1);
  assert.deepEqual([copied, badge], [null, ""]);

  local = { ...local, autoCopy: true };
  await finished(1);
  assert.equal(copied, "'/tmp/a b.pdf'");
  assert.deepEqual([badge, badgeWindow], ["✓", 5]);
});

test("copying a finished download follows the format for its file type", async () => {
  local = { ...local, autoCopy: true, typeFormats: [{ types: ["pdf"], format: "template:@{path}" }] };
  await finished(1);
  assert.equal(copied, "@/tmp/a b.pdf");
});

test("a finished private download shows no mark in a regular window", async () => {
  local = { ...local, autoCopy: true };
  downloads = [PRIVATE_PDF];
  await finished(2);
  assert.equal(copied, "'/tmp/private.pdf'");
  assert.equal(badge, "");
  front = { id: 9, incognito: true };
  await finished(2);
  assert.deepEqual([badge, badgeWindow], ["✓", 9]);
});

test("a finished download that cannot be copied safely leaves the clipboard alone", async () => {
  local = { ...local, autoCopy: true };
  downloads = [{ ...PDF, filename: "/tmp/line\nbreak.txt" }];
  await finished(1);
  assert.deepEqual([copied, badge], [null, "!"]);
  downloads = [{ ...PDF, state: "in_progress" }];
  badge = "";
  await finished(1);
  assert.deepEqual([copied, badge], [null, ""], "the download is no longer finished");
});

const REMEMBERED_PDF = { session: "this-session", id: 1, path: "/tmp/a b.pdf", startTime: "2026-01-01", website: "a.example" };

test("remembers the path of a finished regular download, only when that is turned on", async () => {
  await finished(1);
  assert.equal(local.remembered, undefined);

  local = { ...local, rememberPaths: true };
  downloads = [PDF, PRIVATE_PDF, { ...PDF, id: 3, exists: false }];
  await Promise.all([1, 2, 3].map(finished));
  assert.deepEqual(local.remembered, [REMEMBERED_PDF]);
});

test("forgets a remembered path when its download is erased or its file is deleted", async () => {
  local = { ...local, rememberPaths: true };
  downloads = [PDF, { ...PDF, id: 3, filename: "/tmp/c.pdf" }];
  await Promise.all([1, 3].map(finished));
  await eraseDownload(1);
  assert.deepEqual(local.remembered.map(({ id }) => id), [3]);
  await Promise.all(sessionListeners.map((listener) => listener({ "deleted:3": { newValue: true }, "icon:a.example": { newValue: "x" } })));
  assert.deepEqual(local.remembered, []);
});

test("turning on remembering takes in the regular downloads of this session", async () => {
  local = { ...local, rememberPaths: true };
  downloads = [PDF, PRIVATE_PDF];
  await Promise.all(localListeners.map((listener) => listener({ rememberPaths: { newValue: true } })));
  assert.deepEqual(local.remembered, [REMEMBERED_PDF]);
});

test("forgets a path from an earlier session when its row asks", async () => {
  const earlier = { ...REMEMBERED_PDF, session: "last-week", id: 8 };
  local = { ...local, rememberPaths: true, remembered: [REMEMBERED_PDF, earlier] };
  await receiveMessage({ type: "forget-earlier", id: "earlier:last-week:8" }, {});
  assert.deepEqual(local.remembered, [REMEMBERED_PDF]);
  assert.equal(receiveMessage({ type: "forget-earlier", id: 8 }, {}), undefined);
  assert.equal(receiveMessage({ type: "forget-earlier", id: "earlier:this-session:1" }, { tab: PRIVATE_TAB }), undefined);
});

test("notes when a download stops, but not when it is paused", async () => {
  await changeDownload({ id: 1, state: { current: "interrupted" }, paused: { current: true } });
  assert.equal(session.stops, undefined);
  await changeDownload({ id: 1, paused: { current: false }, canResume: { current: false } });
  await changeDownload({ id: 2, state: { current: "interrupted" } });
  assert.deepEqual(session.stops.map(([id]) => id), [1, 2]);
  await eraseDownload(1);
  assert.deepEqual(session.stops.map(([id]) => id), [2]);
});

const suggestFor = async (text) => {
  let suggestions;
  await typeInAddressBar(text, (found) => { suggestions = found; });
  return suggestions;
};

test("the address bar suggests the downloads of the window in front", async () => {
  downloads = [PDF, { ...PDF, id: 3, filename: "/tmp/notes.txt" }, PRIVATE_PDF, { ...PDF, id: 4, filename: "/tmp/gone.pdf", exists: false }];
  assert.deepEqual(await suggestFor("pdf"), [{ content: "/tmp/a b.pdf", description: "a b.pdf — /tmp" }]);
  assert.deepEqual((await suggestFor("type:txt")).map(({ content }) => content), ["/tmp/notes.txt"]);
  front = { id: 9, incognito: true };
  assert.deepEqual((await suggestFor("")).map(({ content }) => content), ["/tmp/private.pdf"]);
});

test("choosing a suggestion copies its path, in the saved format", async () => {
  downloads = [PDF, { ...PDF, id: 3, filename: "/tmp/notes.txt" }];
  await enterInAddressBar("/tmp/notes.txt");
  assert.equal(copied, "'/tmp/notes.txt'");
  assert.deepEqual([badge, badgeWindow], ["✓", 5]);
});

test("pressing Enter on what was typed copies the first match, or shows that there is none", async () => {
  downloads = [PDF, { ...PDF, id: 3, filename: "/tmp/notes.txt" }];
  await enterInAddressBar(" notes ");
  assert.equal(copied, "'/tmp/notes.txt'");
  copied = null;
  await enterInAddressBar("budget");
  await enterInAddressBar("/tmp/never-downloaded.pdf");
  assert.deepEqual([copied, badge], [null, "!"]);
});

test("the address bar never reaches the other browsing mode", async () => {
  downloads = [PRIVATE_PDF];
  await enterInAddressBar("/tmp/private.pdf");
  await enterInAddressBar("private");
  assert.deepEqual([copied, badge], [null, "!"]);
});
