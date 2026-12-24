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
