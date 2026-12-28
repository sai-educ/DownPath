import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { readNotes } from "../scripts/release-notes.mjs";

const CHANGELOG = `# DownPath changelog

## 0.18.0

- Newest change.

### Copying

- Another change.

## 0.17.0

- Older change.
`;

test("takes only the section of the version", () => {
  assert.equal(readNotes(CHANGELOG, "0.18.0"), "- Newest change.\n\n### Copying\n\n- Another change.");
  assert.equal(readNotes(CHANGELOG, "0.17.0"), "- Older change.");
});

test("a version without notes, or with a similar number, is an error", () => {
  assert.throws(() => readNotes(CHANGELOG, "0.18"), /no notes for version 0\.18/i);
  assert.throws(() => readNotes(CHANGELOG, "0x18.0"), /no notes/i);
  assert.throws(() => readNotes("## 1.0.0\n\n## 0.9.0\n\n- Old.\n", "1.0.0"), /no notes/i);
});

// Without this, a version could reach Mozilla and then have no GitHub release.
test("the changelog describes the version in the manifest", async () => {
  const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");
  const [changelog, manifest] = await Promise.all(["CHANGELOG.md", "extension/manifest.json"].map(read));
  assert.ok(readNotes(changelog, JSON.parse(manifest).version));
});
