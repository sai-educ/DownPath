import { readFile, readdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { test } from "node:test";

const extension = new URL("../extension/", import.meta.url);

test("the standard package has no privileged helpers or new access to pages", async () => {
  const manifest = JSON.parse(await readFile(new URL("manifest.json", extension)));
  assert.deepEqual(manifest.permissions.toSorted(), ["clipboardWrite", "downloads", "downloads.open", "storage"]);
  assert.deepEqual(manifest.optional_permissions, ["tabs"]);
  for (const key of ["host_permissions", "optional_host_permissions", "content_scripts", "experiment_apis"]) {
    assert.equal(manifest[key], undefined);
  }
  const policy = manifest.content_security_policy.extension_pages.split(";").map(s => s.trim());
  for (const directive of ["script-src 'self'", "connect-src 'none'", "object-src 'none'"]) {
    assert.ok(policy.includes(directive));
  }
  const files = await readdir(extension, { recursive: true });
  assert.ok(!files.some(name => name.endsWith(".uc.js") || name.endsWith(".xpi")));
  const options = await readFile(new URL("options/options.html", extension), "utf8");
  assert.doesNotMatch(options, /firefox-script|fx-autoconfig|zen-script/i);
});
