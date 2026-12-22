import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

import { showMessage, showSaved } from "../extension/options/messages.js";

const SECOND = 1000;

// Stands in for the few parts of a page that messages use.
function fakeElement() {
  const classes = new Set();
  return {
    children: [],
    classList: { toggle: (name, isOn) => (isOn ? classes.add(name) : classes.delete(name)) },
    style: {},
    setAttribute() {},
    replaceChildren(...children) {
      this.children = children;
    },
    read() {
      return { text: this.children[0] ?? "", isSaved: classes.has("is-saved") };
    },
  };
}

beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ["setTimeout"] });
  globalThis.document = { createElement: fakeElement };
});

test("a saved message disappears after five seconds", () => {
  const element = fakeElement();

  showSaved(element, "Saved");
  mock.timers.tick(4.9 * SECOND);
  assert.deepEqual(element.read(), { text: "Saved", isSaved: true });

  mock.timers.tick(0.1 * SECOND);
  assert.deepEqual(element.read(), { text: "", isSaved: false });
});

test("saving again starts the five seconds again", () => {
  const element = fakeElement();

  showSaved(element, "Saved");
  mock.timers.tick(3 * SECOND);
  showSaved(element, "Saved");
  mock.timers.tick(4 * SECOND);

  assert.equal(element.read().text, "Saved");
});

test("a problem is not marked as saved, and stays", () => {
  const element = fakeElement();

  showSaved(element, "Saved");
  showMessage(element, "Could not save this setting. Try again.");
  mock.timers.tick(10 * SECOND);

  assert.deepEqual(element.read(), {
    text: "Could not save this setting. Try again.",
    isSaved: false,
  });
});
