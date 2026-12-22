import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../firefox-script/downpath.uc.js", import.meta.url), "utf8");

function drag({ trusted = true, recorded = true, symlink = false, regular = true } = {}) {
  const path = "/tmp/report.pdf";
  const file = { path, exists: () => true, isFile: () => regular, isSymlink: () => symlink };
  let start;
  const records = recorded ? [{ succeeded: true, target: { path, exists: true } }] : [];
  vm.runInNewContext(source, {
    document: { getElementById: () => null },
    window: { addEventListener: (_, fn) => { start = fn; } },
    windowUtils: { loadSheetUsingURIString() {} },
    Ci: {},
    Services: { io: { newURI: () => ({ QueryInterface: () => ({ file }) }) } },
    DownloadsCommon: { getData: () => ({ _downloads: records }) },
  });
  const dataTransfer = {
    getData: () => "file:///tmp/report.pdf",
    mozClearDataAt() {},
    mozSetDataAt(type, value) { this.file = value.path; },
  };
  start({ target: { contentPrincipal: { addonId: "@downpath.sai-educ" } }, dataTransfer, isTrusted: trusted });
  return dataTransfer;
}

test("native drag is copy-only and restricted to verified regular downloads", () => {
  for (const scenario of [{ trusted: false }, { recorded: false }, { symlink: true }, { regular: false }]) {
    assert.equal(drag(scenario).file, undefined);
  }
  assert.equal(drag().file, "/tmp/report.pdf");
  assert.equal(drag().effectAllowed, "copy");
});
