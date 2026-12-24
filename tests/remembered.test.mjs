import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  MAX_REMEMBERED, addRemembered, countRemembered, forgetDownload, forgetEarlier, getSessionId, isEarlierId,
  loadEarlier, pickRemembered, rememberDownloads, rememberExisting, setRememberPaths,
} from "../extension/lib/remembered.js";

const download = (id, values = {}) => ({
  id, filename: `/Users/ana/Downloads/file${id}.pdf`, startTime: new Date(2026, 0, id + 1).toISOString(),
  state: "complete", exists: true, incognito: false, fileSize: 1000 + id, referrer: "https://www.a.example/page", ...values,
});

function storage(local = {}, session = { sessionId: "now" }) {
  const area = (values) => ({
    get: async (key) => (typeof key === "string" ? { [key]: values[key] } : Object.fromEntries(key.map((name) => [name, values[name]]))),
    set: async (changes) => { Object.assign(values, changes); },
    remove: async (key) => { delete values[key]; },
  });
  globalThis.browser = { storage: { local: area(local), session: area(session) } };
  return { local, session };
}

afterEach(() => { delete globalThis.browser; });

test("names each browser session once", async () => {
  const { session } = storage({}, {});
  const id = await getSessionId();
  assert.match(id, /^[0-9a-f-]{36}$/);
  assert.equal(await getSessionId(), id);
  assert.equal(session.sessionId, id);
});

test("remembers finished regular downloads, newest first, with where they came from", async () => {
  const { local } = storage({ rememberPaths: true });
  await rememberDownloads([download(1), download(2)]);
  assert.deepEqual(local.remembered, [
    { session: "now", id: 2, path: "/Users/ana/Downloads/file2.pdf", startTime: download(2).startTime, fileSize: 1002, website: "a.example" },
    { session: "now", id: 1, path: "/Users/ana/Downloads/file1.pdf", startTime: download(1).startTime, fileSize: 1001, website: "a.example" },
  ]);
});

test("never remembers private, unfinished or missing downloads, or anything while turned off", async () => {
  const { local } = storage({ rememberPaths: true });
  await rememberDownloads([
    download(1, { incognito: true }), download(2, { state: "in_progress" }), download(3, { exists: false }),
    download(4, { filename: "" }), download(5, { incognito: undefined }),
  ]);
  assert.equal(local.remembered, undefined);
  local.rememberPaths = false;
  await rememberDownloads([download(6)]);
  assert.equal(local.remembered, undefined);
});

test("a download that finishes again is remembered once", async () => {
  const { local } = storage({ rememberPaths: true });
  await rememberDownloads([download(1)]);
  await rememberDownloads([download(1, { filename: "/tmp/renamed.pdf" })]);
  assert.deepEqual(local.remembered.map(({ path }) => path), ["/tmp/renamed.pdf"]);
});

test("the oldest paths make room for new ones", () => {
  const item = (id) => ({ session: "s", id, path: "/tmp/" + id, startTime: new Date(2026, 0, 1, 0, id).toISOString() });
  const full = Array.from({ length: MAX_REMEMBERED }, (_, i) => item(MAX_REMEMBERED - i));
  const next = addRemembered(full, item(500));
  assert.equal(next.length, MAX_REMEMBERED);
  assert.deepEqual([next[0].id, next.at(-1).id], [500, 2]);
});

test("simultaneous downloads do not overwrite one another", async () => {
  const { local } = storage({ rememberPaths: true });
  await Promise.all([1, 2, 3, 4, 5].map((id) => rememberDownloads([download(id)])));
  assert.deepEqual(local.remembered.map(({ id }) => id), [5, 4, 3, 2, 1]);
});

test("turning on remembering takes in the regular downloads of this session", async () => {
  const { local } = storage({ rememberPaths: true });
  let query;
  browser.downloads = { search: async (asked) => { query = asked; return [download(1), download(2, { incognito: true })]; } };
  await rememberExisting();
  assert.deepEqual(query, { state: "complete", exists: true, orderBy: ["incognito", "-startTime"], limit: MAX_REMEMBERED });
  assert.deepEqual(local.remembered.map(({ id }) => id), [1]);
});

test("forgets a download of this session by its ID, and an earlier one by its row", async () => {
  const old = { session: "before", id: 1, path: "/tmp/old.pdf", startTime: "2025-12-01T10:00:00.000Z" };
  const { local } = storage({ rememberPaths: true, remembered: [old] });
  await rememberDownloads([download(1)]);
  await forgetDownload(1);
  assert.deepEqual(local.remembered, [old], "the earlier session had its own download 1");
  await forgetEarlier("earlier:before:1");
  assert.deepEqual(local.remembered, []);
});

test("only the paths of earlier sessions are listed, as rows that can be copied", async () => {
  const old = { session: "before", id: 7, path: "C:\\Users\\Ana\\old.zip", startTime: "2025-12-01T10:00:00.000Z", fileSize: 5, website: "a.example" };
  storage({ rememberPaths: true, remembered: [{ ...old, session: "now", id: 8 }, old] });
  assert.deepEqual(await loadEarlier(), [{
    id: "earlier:before:7", path: "C:\\Users\\Ana\\old.zip", name: "old.zip", folder: "C:\\Users\\Ana",
    startTime: old.startTime, fileSize: 5, website: "a.example", websiteIcon: "",
    mayBeWebPage: false, isDuplicate: false, isMissing: false, isPrivate: false, isEarlier: true,
  }]);
  assert.equal(isEarlierId("earlier:before:7"), true);
  assert.equal(isEarlierId(7), false);
});

test("lists nothing while remembering is off", async () => {
  storage({ remembered: [{ session: "before", id: 7, path: "/tmp/a", startTime: "2025-12-01T10:00:00.000Z" }] });
  assert.deepEqual(await loadEarlier(), []);
});

test("turning remembering off deletes every remembered path", async () => {
  const { local } = storage({ rememberPaths: true });
  await rememberDownloads([download(1)]);
  assert.equal(await countRemembered(), 1);
  await setRememberPaths(false);
  assert.deepEqual(local, { rememberPaths: false });
  assert.equal(await countRemembered(), 0);
  await setRememberPaths(true);
  assert.equal(local.rememberPaths, true);
});

test("keeps only stored paths that are still valid", () => {
  const good = { session: "s", id: 1, path: "/tmp/a", startTime: "2026-01-01T00:00:00.000Z" };
  const bad = [null, "x", { ...good, id: "1" }, { ...good, path: "" }, { ...good, startTime: "soon" }, { ...good, session: 5 }];
  assert.deepEqual(pickRemembered([good, ...bad]), [good]);
  assert.deepEqual(pickRemembered({ 0: good }), []);
});
