import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { readFile } from "node:fs/promises";

import {
  COPY_LATEST_COMMAND, OPEN_POPUP_COMMAND, describeShortcut, findConflict, getShortcut, readShortcut,
} from "../extension/lib/shortcut.js";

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

const useCommands = () => {
  globalThis.browser = {
    commands: {
      getAll: async () => [
        { name: "_execute_action", shortcut: "F1", description: "Open DownPath" },
        { name: "copy-latest-path", shortcut: "F8", description: "Copy the path" },
      ],
    },
  };
};

test("finds the current shortcut of each command", async () => {
  useCommands();

  assert.equal(await getShortcut(COPY_LATEST_COMMAND), "F8");
  assert.equal(await getShortcut(OPEN_POPUP_COMMAND), "F1");
});

test("finds the other command that already uses a shortcut", async () => {
  useCommands();

  assert.equal((await findConflict(COPY_LATEST_COMMAND, "F1")).name, OPEN_POPUP_COMMAND);
  assert.equal(await findConflict(COPY_LATEST_COMMAND, "F8"), undefined);
  assert.equal(await findConflict(COPY_LATEST_COMMAND, "F2"), undefined);
});

test("two commands without a shortcut do not conflict", async () => {
  globalThis.browser = {
    commands: { getAll: async () => [{ name: "_execute_action", shortcut: "" }, { name: "copy-latest-path", shortcut: "" }] },
  };

  assert.equal(await findConflict(COPY_LATEST_COMMAND, ""), undefined);
});

test("the manifest and the settings page offer both commands", async () => {
  const read = (path) => readFile(new URL("../extension/" + path, import.meta.url), "utf8");
  const { commands } = JSON.parse(await read("manifest.json"));
  const settings = await read("options/options.html");

  assert.deepEqual(Object.keys(commands).sort(), [OPEN_POPUP_COMMAND, COPY_LATEST_COMMAND].sort());
  const keys = Object.values(commands).flatMap(({ suggested_key: { default: key, mac } }) => [key, mac]);
  assert.equal(new Set(keys).size, keys.length);
  for (const name of Object.keys(commands)) {
    assert.ok(settings.includes(`data-command="${name}"`));
  }
});
