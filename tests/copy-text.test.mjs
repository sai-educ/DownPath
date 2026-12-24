import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { formatEntries, formatEntriesNow, formatEntry, getKnownDetails, readDetails } from "../extension/lib/copy-text.js";

const entry = (name, extra = {}) => ({ id: 1, name, path: "/tmp/" + name, ...extra });
const ITEM = { id: 1, filename: "/tmp/a.pdf", incognito: false, url: "https://a.example/a.pdf" };

function withDownloads(items) {
  const asked = [];
  globalThis.browser = { downloads: { search: async ({ id }) => { asked.push(id); return items.filter((item) => item.id === id); } } };
  return asked;
}

afterEach(() => { delete globalThis.browser; });

test("knows the size of a file that has one", () => {
  assert.deepEqual(getKnownDetails({ fileSize: 2048 }), { size: "2 KB" });
  assert.deepEqual(getKnownDetails({}), {});
});

test("looks up the download link only for a format that uses it", async () => {
  const asked = withDownloads([ITEM]);
  assert.deepEqual(await readDetails(entry("a.pdf"), "template:{path}", false), {});
  assert.deepEqual(asked, []);
  assert.deepEqual(await readDetails(entry("a.pdf", { fileSize: 2048 }), "template:{source}", false),
    { size: "2 KB", source: "https://a.example/a.pdf" });
  assert.deepEqual(asked, [1]);
});

test("gives no link from the other browsing mode, another file, or a remembered path", async () => {
  withDownloads([ITEM]);
  const format = "template:{source}";
  assert.deepEqual(await readDetails(entry("a.pdf"), format, true), {});
  assert.deepEqual(await readDetails(entry("b.pdf"), format, false), {});
  assert.deepEqual(await readDetails(entry("a.pdf", { id: "earlier:1" }), format, false), {});
});

test("gives no link that is not a short web address", async () => {
  const format = "template:{source}";
  for (const url of ["data:text/plain,secret", "blob:https://a.example/1", "https://a.example/" + "x".repeat(2048), "https://a.example/\u202e"]) {
    withDownloads([{ ...ITEM, url }]);
    assert.deepEqual(await readDetails(entry("a.pdf"), format, false), {});
  }
});

test("copies each file in the format for its type", async () => {
  const settings = { pathFormat: "plain", rules: [{ types: ["csv"], format: "template:read({quoted})" }], isPrivate: false };
  assert.equal(await formatEntry(entry("a b.csv"), settings), 'read("/tmp/a b.csv")');
  assert.equal(await formatEntry(entry("a b.pdf"), settings), "/tmp/a b.pdf");
});

test("puts shell arguments on one line, and other formats on a line each", async () => {
  const files = [entry("a b.pdf"), entry("c.csv")];
  const shell = { pathFormat: "posix", rules: [], isPrivate: false };
  assert.equal(await formatEntries(files, shell), "'/tmp/a b.pdf' '/tmp/c.csv'");
  assert.equal(await formatEntries(files, { ...shell, pathFormat: "plain" }), "/tmp/a b.pdf\n/tmp/c.csv");
  const mixed = { ...shell, rules: [{ types: ["csv"], format: "template:@{path}" }] };
  assert.equal(await formatEntries(files, mixed), "'/tmp/a b.pdf'\n@/tmp/c.csv");
});

test("copies nothing when one path is unsafe", async () => {
  const files = [entry("a.pdf"), entry("two\nlines.pdf")];
  await assert.rejects(formatEntries(files, { pathFormat: "posix", rules: [], isPrivate: false }), RangeError);
});

test("gives the text at once unless a download link has to be looked up", async () => {
  const settings = { pathFormat: "posix", rules: [{ types: ["csv"], format: "template:{source}" }], isPrivate: false };
  assert.equal(formatEntriesNow([entry("a.pdf", { fileSize: 2048 })], settings), "'/tmp/a.pdf'");
  assert.throws(() => formatEntriesNow([entry("two\nlines.pdf")], settings), RangeError);
  withDownloads([{ ...ITEM, filename: "/tmp/c.csv" }]);
  const text = formatEntriesNow([entry("a.pdf"), entry("c.csv")], settings);
  assert.ok(text instanceof Promise);
  assert.equal(await text, "'/tmp/a.pdf'\nhttps://a.example/a.pdf");
});
