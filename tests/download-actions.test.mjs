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
    "Home-Relative Path": "~/My Files/a b.pdf",
    "POSIX Shell": "'/Users/ana/My Files/a b.pdf'",
    "PowerShell": "'/Users/ana/My Files/a b.pdf'",
    "File URL": "file:///Users/ana/My%20Files/a%20b.pdf",
  });
});

test("adds Command Prompt, WSL and Git Bash for a path on a Windows drive", () => {
  const choices = copyAll("C:\\Files\\a.pdf", "plain");
  assert.equal(choices["Command Prompt"], '"C:\\Files\\a.pdf"');
  assert.equal(choices["WSL Shell"], "'/mnt/c/Files/a.pdf'");
  assert.equal(choices["Git Bash"], "'/c/Files/a.pdf'");
  const network = copyAll("\\\\server\\share\\a.pdf", "plain");
  assert.ok("Command Prompt" in network && !("WSL Shell" in network) && !("Git Bash" in network));
});

test("a custom format gets the size at once, and the download link after asking", async (t) => {
  globalThis.browser = { downloads: { search: async () => [{ id: 7, filename: "/tmp/a.pdf", incognito: false, url: "https://a.example/a.pdf" }] } };
  t.after(() => { delete globalThis.browser; });
  const entry = { ...entryFor("/tmp/a.pdf"), id: 7, fileSize: 2048, isPrivate: false };
  const [size, source] = getCopyChoices(entry, "plain", ["{name}: {size}", "{source}"]).slice(-2);
  assert.equal(size.getText(), "a.pdf: 2 KB");
  assert.equal(await source.getText(), "https://a.example/a.pdf");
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
