import assert from "node:assert/strict";
import { test } from "node:test";

import { getFileType } from "../extension/lib/file-types.js";

test("labels a file with its extension and groups similar types", () => {
  assert.deepEqual(getFileType("Invoice.PDF"), { label: "PDF", kind: "pdf" });
  assert.deepEqual(getFileType("Letter.docx"), { label: "DOCX", kind: "document" });
  assert.deepEqual(getFileType("archive.tar.gz"), { label: "GZ", kind: "archive" });
});

test("recognizes Markdown by any of its extensions", () => {
  assert.equal(getFileType("Notes.md").kind, "markdown");
  assert.equal(getFileType("README.MARKDOWN").kind, "markdown");
  assert.notEqual(getFileType("md.pdf").kind, "markdown");
});

test("still labels types it does not know", () => {
  assert.deepEqual(getFileType("model.stl"), { label: "STL", kind: "other" });
});

test("uses a general label when there is no short extension", () => {
  for (const name of ["LICENSE", ".gitignore", "Version 1.2 final", "film.torrent", ""]) {
    assert.deepEqual(getFileType(name), { label: "FILE", kind: "other" });
  }
});
