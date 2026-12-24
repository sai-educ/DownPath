import assert from "node:assert/strict";
import { test } from "node:test";

import { getCopyChoices } from "../extension/lib/download-actions.js";
import { splitPath } from "../extension/lib/paths.js";

const entryFor = (path) => ({ path, ...splitPath(path) });
const copyAll = (path, format) => Object.fromEntries(
  getCopyChoices(entryFor(path), format).filter(({ disabled }) => !disabled).map(({ label, getText }) => [label, getText()]),
);

test("offers every way to copy a macOS or Linux path", () => {
  assert.deepEqual(copyAll("/Users/ana/My Files/a b.pdf", "posix"), {
    "File Name": "a b.pdf",
    "Folder Path": "'/Users/ana/My Files'",
    "Markdown Link": "[a b.pdf](file:///Users/ana/My%20Files/a%20b.pdf)",
    "Plain Path": "/Users/ana/My Files/a b.pdf",
    "POSIX Shell": "'/Users/ana/My Files/a b.pdf'",
    "PowerShell": "'/Users/ana/My Files/a b.pdf'",
    "File URL": "file:///Users/ana/My%20Files/a%20b.pdf",
  });
});

test("adds Command Prompt for a Windows path", () => {
  assert.equal(copyAll("C:\\Files\\a.pdf", "plain")["Command Prompt"], '"C:\\Files\\a.pdf"');
});

test("holds back only the folder path when the saved format is unavailable", () => {
  const labels = Object.keys(copyAll("/tmp/a.pdf", ""));
  assert.ok(!labels.includes("Folder Path"));
  assert.ok(labels.includes("File Name") && labels.includes("Plain Path"));
});

test("adds custom formats after the others", () => {
  const choices = getCopyChoices(entryFor("/tmp/a.pdf"), "template:@{path}", ["@{path}", "<{name}>"]);
  assert.deepEqual(choices.slice(-2).map(({ label, getText }) => [label, getText()]), [["@{path}", "@/tmp/a.pdf"], ["<{name}>", "<a.pdf>"]]);
  assert.equal(choices.find(({ label }) => label === "Folder Path").getText(), "/tmp");
});
