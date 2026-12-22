import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { formatPath } from "../extension/lib/paths.js";

// Fixed, inert fixtures only. Verify the actual argument received by a child
// process rather than matching the formatter's expected quote characters.
const samples = [
  "C:\\My Files\\Quarter 1 (final).txt",
  "C:\\Ana's Downloads\\Plans & drafts.pdf",
  "C:\\My Files\\$notes.txt",
  "\\\\server\\shared files\\team report.docx",
];
for (const shell of ["powershell.exe", "pwsh.exe", "cmd.exe"]) {
  test(shell + " preserves a path as one literal argument", { skip: process.platform !== "win32" }, () => {
    const cmd = shell === "cmd.exe";
    for (const sample of samples) {
      const argument = formatPath(sample, cmd ? "cmd" : "powershell");
      const command = 'node -p "JSON.stringify(process.argv.slice(1))" ' + argument;
      const args = cmd ? ["/d", "/v:off", "/c", command] :
        ["-NoProfile", "-NonInteractive", "-Command", command];
      const result = spawnSync(shell, args, {
        encoding: "utf8", windowsVerbatimArguments: cmd, timeout: 15000,
      });
      assert.equal(result.status, 0, result.error?.message || result.stderr);
      assert.deepEqual(JSON.parse(result.stdout.trim()), [sample]);
    }
  });
}
