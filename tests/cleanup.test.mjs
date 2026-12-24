import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { deleteCopies, findCleanup, removeMissing } from "../extension/lib/cleanup.js";

import { fakeBrowser } from "./download-fixture.mjs";

const file = (id, name, values = {}) => ({
  id, filename: "/tmp/" + name, fileSize: 10, incognito: false, exists: true, state: "complete",
  startTime: new Date(1700000000000 + id).toISOString(), url: "https://a.example/" + name, ...values,
});

afterEach(() => { delete globalThis.browser; });

test("finds missing files and later copies, and never the earliest copy", async () => {
  globalThis.browser = fakeBrowser([
    file(1, "report.pdf"),
    file(2, "report(1).pdf"),
    file(3, "report (2).pdf"),
    file(4, "report(3).pdf", { fileSize: 11 }), // Another size, so another file.
    file(5, "gone.zip", { exists: false }),
    file(6, "report(4).pdf", { exists: false }), // A copy that is already gone.
    file(7, "private(1).pdf", { incognito: true }),
    file(8, "private.pdf", { incognito: true }),
  ]);
  const { missing, copies } = await findCleanup();
  assert.deepEqual(missing.map(({ id }) => id), [6, 5]);
  assert.deepEqual(copies.map(({ id }) => id), [3, 2]);
});

test("a file downloaded again to the same path is not a copy to delete", async () => {
  globalThis.browser = fakeBrowser([file(1, "report.pdf"), file(2, "report.pdf")]);
  assert.deepEqual((await findCleanup()).copies, []);
});

test("looks through every page of a long list", async () => {
  const many = Array.from({ length: 200 }, (_, id) => file(id, id % 2 ? `file${id}.txt` : "same.txt"));
  globalThis.browser = fakeBrowser(many);
  const { copies, missing } = await findCleanup();
  assert.equal(copies.length, 0, "the same path each time");
  assert.equal(missing.length, 0);
  globalThis.browser = fakeBrowser(many.map((item) => ({ ...item, filename: `/tmp/${item.id}/same.txt` })));
  assert.equal((await findCleanup()).copies.length, 199);
});

test("removing missing files only takes them out of the list", async () => {
  const erased = [];
  globalThis.browser = { downloads: {
    erase: async ({ id }) => { if (id === 2) throw new Error("gone"); erased.push(id); },
    removeFile: async () => assert.fail("deleted a file"),
  } };
  assert.equal(await removeMissing([{ id: 1 }, { id: 2 }, { id: 3 }]), 2);
  assert.deepEqual(erased, [1, 3]);
});

test("deleting copies marks each deleted file, and counts only those", async (t) => {
  t.mock.method(console, "error", () => {});
  const marked = [];
  globalThis.browser = {
    downloads: { removeFile: async (id) => { if (id === 2) throw new Error("already gone"); } },
    storage: { session: { set: async (values) => { marked.push(...Object.keys(values)); } } },
  };
  assert.equal(await deleteCopies([{ id: 1 }, { id: 2 }, { id: 3 }]), 2);
  assert.deepEqual(marked, ["deleted:1", "deleted:3"]);
});
