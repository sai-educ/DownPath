import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { describeShortcut, getShortcut, readShortcut } from "../extension/lib/shortcut.js";

const MAC = true;
const OTHER = false;

// Builds the parts of a keydown event that the shortcut picker reads.
const press = (code, { key = "", ctrl = false, alt = false, shift = false, meta = false, keyCode = 0 } = {}) => ({
  key,
  code,
  keyCode: /^(Key|Digit)/.test(code) ? code.charCodeAt(code.length - 1) : keyCode,
  ctrlKey: ctrl,
  altKey: alt,
  shiftKey: shift,
  metaKey: meta,
});

const VALID_CASES = [
  ["Control and Shift on a Mac", press("KeyC", { ctrl: true, shift: true }), MAC, "MacCtrl+Shift+C"],
  ["Command and Option on a Mac", press("KeyP", { meta: true, alt: true }), MAC, "Alt+Command+P"],
  ["Ctrl and Shift on other systems", press("KeyC", { ctrl: true, shift: true }), OTHER, "Ctrl+Shift+C"],
  ["Alt alone on other systems", press("Digit1", { alt: true }), OTHER, "Alt+1"],
  ["an arrow key", press("ArrowUp", { ctrl: true }), OTHER, "Ctrl+Up"],
  ["a comma", press("Comma", { ctrl: true, shift: true, keyCode: 188 }), OTHER, "Ctrl+Shift+Comma"],
  ["a function key on its own", press("F8"), MAC, "F8"],
  ["A on a French keyboard", { ...press("KeyQ", { ctrl: true }), keyCode: 65 }, OTHER, "Ctrl+A"],
  ["M on a French keyboard", press("Semicolon", { ctrl: true, keyCode: 77 }), OTHER, "Ctrl+M"],
  ["W on a Dvorak keyboard", press("Comma", { ctrl: true, shift: true, keyCode: 87 }), OTHER, "Ctrl+Shift+W"],
];

for (const [label, event, isMac, expected] of VALID_CASES) {
  test(`reads ${label}`, () => {
    assert.deepEqual(readShortcut(event, isMac), { shortcut: expected, problem: "" });
  });
}

const INVALID_CASES = [
  ["a letter on its own", press("KeyC"), OTHER, /Ctrl or Alt/],
  ["Shift and a letter", press("KeyC", { shift: true }), OTHER, /Ctrl or Alt/],
  ["Option without Control or Command on a Mac", press("KeyC", { alt: true, shift: true }), MAC, /Control or Command/],
  ["three modifier keys", press("KeyC", { ctrl: true, alt: true, shift: true }), OTHER, /more than two/],
  ["the Windows key", press("KeyK", { ctrl: true, meta: true }), OTHER, /Windows or Super/],
  ["a key browsers do not support", press("Slash", { ctrl: true }), OTHER, /cannot be used/],
];

for (const [label, event, isMac, problem] of INVALID_CASES) {
  test(`rejects ${label} and says why`, () => {
    const result = readShortcut(event, isMac);
    assert.equal(result.shortcut, "");
    assert.match(result.problem, problem);
  });
}

test("waits quietly while only modifier keys are held", () => {
  const control = press("ControlLeft", { key: "Control", ctrl: true, keyCode: 17 });
  const capsLockAsControl = press("CapsLock", { key: "Control", ctrl: true, keyCode: 17 });

  assert.deepEqual(readShortcut(control, MAC), { shortcut: "", problem: "" });
  assert.deepEqual(readShortcut(capsLockAsControl, OTHER), { shortcut: "", problem: "" });
});

test("names keys the way each system does", () => {
  assert.equal(describeShortcut("MacCtrl+Shift+C", MAC), "Control+Shift+C");
  assert.equal(describeShortcut("Alt+Command+P", MAC), "Option+Command+P");
  assert.equal(describeShortcut("Alt+Shift+C", OTHER), "Alt+Shift+C");
  assert.equal(describeShortcut("", MAC), "Not set");
});

afterEach(() => {
  delete globalThis.browser;
});

test("finds the current shortcut", async () => {
  globalThis.browser = {
    commands: {
      getAll: async () => [{ name: "other", shortcut: "F1" }, { name: "copy-latest-path", shortcut: "F8" }],
    },
  };

  assert.equal(await getShortcut(), "F8");
});
