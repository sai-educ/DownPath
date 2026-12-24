import assert from "node:assert/strict";
import { test } from "node:test";

import { getFileType, mayBeWebPage } from "../extension/lib/file-types.js";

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

test("suspects a web page only behind a type that is never one", () => {
  assert.equal(mayBeWebPage("report.pdf", "text/html"), true);
  assert.equal(mayBeWebPage("Data.XLSX", "Text/HTML; charset=utf-8"), true);
  assert.equal(mayBeWebPage("setup.dmg", "application/xhtml+xml"), true);

  assert.equal(mayBeWebPage("report.pdf", "application/pdf"), false);
  assert.equal(mayBeWebPage("report.pdf", "application/octet-stream"), false);
  assert.equal(mayBeWebPage("report.pdf", undefined), false);
  assert.equal(mayBeWebPage("page.html", "text/html"), false);
  assert.equal(mayBeWebPage("download", "text/html"), false);
});

// Websites often send plain text with the wrong type, and the file is fine.
test("does not suspect text files", () => {
  for (const name of ["data.csv", "data.tsv", "notes.txt", "paper.tex", "notes.md", "script.py", "chart.svg"]) {
    assert.equal(mayBeWebPage(name, "text/html"), false, name);
  }
});
