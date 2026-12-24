import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { setImmediate as flush } from "node:timers/promises";

const OPEN = "_execute_action";
const COPY = "copy-latest-path";
const DEFAULTS = { [OPEN]: "Alt+Shift+D", [COPY]: "Alt+Shift+C" };

function element() {
  const classes = new Set();
  const listeners = {};
  return {
    listeners,
    style: {},
    text: "",
    classList: {
      toggle: (name, isOn) => (isOn ? classes.add(name) : classes.delete(name)),
      contains: (name) => classes.has(name),
    },
    setAttribute() {},
    addEventListener: (name, fn) => { listeners[name] = fn; },
    replaceChildren(text = "") { this.text = text; },
  };
}

// Opens the settings page with the given shortcuts already saved.
async function openSettings(t, saved) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const shortcuts = { ...saved };
  const message = element();
  const sections = Object.fromEntries([COPY, OPEN].map((command) => {
    const parts = { kbd: element(), ".change": element(), ".reset": element() };
    return [command, { parts, dataset: { command }, querySelector: (selector) => parts[selector] }];
  }));
  globalThis.document = {
    getElementById: () => message, createElement: element, querySelectorAll: () => Object.values(sections),
  };
  globalThis.browser = {
    runtime: { getPlatformInfo: async () => ({ os: "linux" }) },
    commands: {
      getAll: async () => Object.entries(shortcuts).map(([name, shortcut]) => ({ name, shortcut, description: name })),
      update: async ({ name, shortcut }) => { shortcuts[name] = shortcut; },
      reset: async (name) => { shortcuts[name] = DEFAULTS[name]; },
    },
  };
  await import("../extension/options/options.js?" + t.name);
  await flush();
  const press = async (command, code) => {
    const { listeners } = sections[command].parts[".change"];
    listeners.click();
    listeners.keydown({ key: code, code, keyCode: 0, preventDefault() {} });
    await flush();
  };
  const reset = async (command) => {
    sections[command].parts[".reset"].listeners.click();
    await flush();
  };
  return { shortcuts, message, press, reset, shown: (command) => sections[command].parts.kbd.textContent };
}

afterEach(() => {
  delete globalThis.browser;
  delete globalThis.document;
});

test("changes one shortcut and leaves the other", async (t) => {
  const page = await openSettings(t, DEFAULTS);
  assert.equal(page.message.text, "");
  await page.press(OPEN, "F9");
  assert.deepEqual(page.shortcuts, { ...DEFAULTS, [OPEN]: "F9" });
  assert.equal(page.shown(OPEN), "F9");
  assert.equal(page.message.text, "Shortcut saved");
});

test("does not save keys that the other shortcut uses", async (t) => {
  const page = await openSettings(t, { ...DEFAULTS, [OPEN]: "F9" });
  await page.press(COPY, "F9");
  assert.equal(page.shortcuts[COPY], DEFAULTS[COPY]);
  assert.match(page.message.text, /already uses/);
});

test("does not restore a default that the other shortcut uses", async (t) => {
  const saved = { [OPEN]: "F9", [COPY]: DEFAULTS[OPEN] };
  const page = await openSettings(t, saved);
  await page.reset(OPEN);
  assert.deepEqual(page.shortcuts, saved);
  assert.equal(page.shown(OPEN), "F9");
  assert.match(page.message.text, /already uses/);
});

test("warns on opening when an update gave both shortcuts the same keys", async (t) => {
  const page = await openSettings(t, { [OPEN]: "Alt+Shift+D", [COPY]: "Alt+Shift+D" });
  assert.match(page.message.text, /same keys/);
});
