import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

function element() {
  return {
    value: "", text: "", style: {}, classList: { toggle() {} }, setAttribute() {},
    addEventListener(name, fn) { this[name] = fn; },
    replaceChildren(text = "") { this.text = text; },
  };
}

async function openFormats(t, stored) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const elements = { templates: element(), "save-templates": element(), "formats-message": element() };
  globalThis.document = { getElementById: (id) => elements[id], createElement: element };
  globalThis.browser = { storage: { local: {
    get: async (key) => (key in stored ? { [key]: stored[key] } : {}),
    set: async (values) => { Object.assign(stored, values); },
  } } };
  await import("../extension/options/formats.js?" + t.name);
  return { input: elements.templates, message: elements["formats-message"], save: elements["save-templates"] };
}

afterEach(() => {
  delete globalThis.browser;
  delete globalThis.document;
});

test("saves the formats on the settings page", async (t) => {
  const stored = { templates: ["@{path}"] };
  const { input, message, save } = await openFormats(t, stored);
  assert.equal(input.value, "@{path}");
  input.value = "@{path}\n\n <{url}>";
  await save.click();
  assert.deepEqual(stored.templates, ["@{path}", "<{url}>"]);
  assert.equal(input.value, "@{path}\n<{url}>");
  assert.equal(message.text, "Saved");
});

test("keeps the text and the saved formats when a line is not valid", async (t) => {
  const stored = { templates: ["@{path}"] };
  const { input, message, save } = await openFormats(t, stored);
  input.value = "@{path}\noops";
  await save.click();
  assert.deepEqual(stored.templates, ["@{path}"]);
  assert.equal(input.value, "@{path}\noops");
  assert.match(message.text, /oops/);
});

test("says when the format in use was removed", async (t) => {
  const { input, message, save } = await openFormats(t, { templates: ["@{path}"], pathFormat: "template:@{path}" });
  input.value = "";
  await save.click();
  assert.match(message.text, /choose another/i);
});

test("says which format is now in use after editing it", async (t) => {
  const stored = { templates: ["@{path}"], pathFormat: "template:@{path}" };
  const { input, message, save } = await openFormats(t, stored);
  input.value = "{name}";
  await save.click();
  assert.equal(stored.pathFormat, "template:{name}");
  assert.match(message.text, /now copies as “\{name\}”/);
});

test("cannot replace formats that failed to load", async (t) => {
  t.mock.method(console, "error", () => {});
  const stored = {};
  Object.defineProperty(stored, "templates", { enumerable: true, get() { throw new Error("unavailable"); } });
  const { message, save } = await openFormats(t, stored);
  assert.equal(save.disabled, true);
  assert.match(message.text, /could not load/i);
});

async function openTypeFormats(t, stored) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const elements = { "type-formats": element(), "save-type-formats": element(), "type-formats-message": element() };
  globalThis.document = { getElementById: (id) => elements[id], createElement: element };
  globalThis.browser = { storage: { local: {
    get: async (key) => (key in stored ? { [key]: stored[key] } : {}),
    set: async (values) => { Object.assign(stored, values); },
  } } };
  await import("../extension/options/type-formats.js?" + t.name);
  return { input: elements["type-formats"], message: elements["type-formats-message"], save: elements["save-type-formats"] };
}

test("saves the formats for file types, and writes them back tidily", async (t) => {
  const stored = { typeFormats: [{ types: ["sh"], format: "posix" }] };
  const { input, message, save } = await openTypeFormats(t, stored);
  assert.equal(input.value, "sh = posix");
  input.value = "sh=posix\n\n .CSV, tsv =  read({quoted})";
  await save.click();
  assert.deepEqual(stored.typeFormats, [
    { types: ["sh"], format: "posix" }, { types: ["csv", "tsv"], format: "template:read({quoted})" },
  ]);
  assert.equal(input.value, "sh = posix\ncsv tsv = read({quoted})");
  assert.equal(message.text, "Saved");
});

test("keeps the text and the saved rules when a line is not valid", async (t) => {
  const stored = { typeFormats: [{ types: ["sh"], format: "posix" }] };
  const { input, message, save } = await openTypeFormats(t, stored);
  input.value = "csv read({quoted})";
  await save.click();
  assert.deepEqual(stored.typeFormats, [{ types: ["sh"], format: "posix" }]);
  assert.equal(input.value, "csv read({quoted})");
  assert.match(message.text, /equals sign/);
});

test("cannot replace rules that failed to load", async (t) => {
  t.mock.method(console, "error", () => {});
  const stored = {};
  Object.defineProperty(stored, "typeFormats", { enumerable: true, get() { throw new Error("unavailable"); } });
  const { message, save } = await openTypeFormats(t, stored);
  assert.equal(save.disabled, true);
  assert.match(message.text, /could not load/i);
});

async function openBehavior(t, stored) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const elements = { "auto-copy": element(), "remember-paths": element(), "forget-paths": element(), "behavior-message": element() };
  let change;
  globalThis.document = { getElementById: (id) => elements[id], createElement: element };
  globalThis.browser = { storage: { local: {
    get: async (key) => Object.fromEntries([key].flat().filter((name) => name in stored).map((name) => [name, stored[name]])),
    set: async (values) => { Object.assign(stored, values); },
    remove: async (key) => { delete stored[key]; },
    onChanged: { addListener: (listener) => { change = listener; } },
  } } };
  await import("../extension/options/behavior.js?" + t.name);
  return {
    autoCopy: elements["auto-copy"], remember: elements["remember-paths"], forget: elements["forget-paths"],
    message: elements["behavior-message"], change: async () => { change(); await new Promise(setImmediate); },
  };
}

const REMEMBERED = [1, 2].map((id) => ({ session: "s", id, path: "/tmp/" + id, startTime: "2026-01-01T00:00:00.000Z" }));

test("shows and saves whether to copy and remember on its own", async (t) => {
  const stored = { rememberPaths: true, remembered: REMEMBERED };
  const page = await openBehavior(t, stored);
  assert.deepEqual([page.autoCopy.checked, page.remember.checked], [false, true]);
  assert.deepEqual([page.forget.textContent, page.forget.disabled], ["Forget 2 remembered paths", false]);
  page.autoCopy.checked = true;
  await page.autoCopy.change();
  assert.equal(stored.autoCopy, true);
  assert.equal(page.message.text, "Saved");
});

test("turning remembering off deletes the paths, and says how many are left", async (t) => {
  const stored = { rememberPaths: true, remembered: REMEMBERED };
  const page = await openBehavior(t, stored);
  page.remember.checked = false;
  await page.remember.change();
  assert.deepEqual(stored, { rememberPaths: false });
  assert.deepEqual([page.forget.textContent, page.forget.disabled], ["Forget 0 remembered paths", true]);
});

test("forgets the remembered paths and keeps remembering, and counts new ones as they arrive", async (t) => {
  const stored = { rememberPaths: true, remembered: REMEMBERED };
  const page = await openBehavior(t, stored);
  await page.forget.click();
  assert.deepEqual(stored, { rememberPaths: true });
  assert.equal(page.message.text, "Forgotten");
  stored.remembered = REMEMBERED.slice(0, 1);
  await page.change();
  assert.equal(page.forget.textContent, "Forget 1 remembered path");
});
