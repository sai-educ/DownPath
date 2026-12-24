import assert from "node:assert/strict";
import { test } from "node:test";

import { createSelection, describeSelection } from "../extension/lib/selection.js";

const FILES = [5, 4, 3, 2, 1].map((id) => ({ id, name: `file${id}.pdf`, startTime: new Date(2026, 0, id).toISOString() }));
const [five, four, three, two, one] = FILES;
const ids = (selection) => selection.list().map(({ id }) => id);

function select() {
  const changes = [];
  const selection = createSelection(() => changes.push(selection.size));
  return { selection, changes };
}

test("choosing a file again takes it out", () => {
  const { selection, changes } = select();
  selection.toggle(three);
  selection.toggle(five);
  assert.deepEqual(ids(selection), [5, 3], "newest first, whatever the order of choosing");
  assert.equal(selection.has(3), true);
  selection.toggle(three);
  assert.deepEqual(ids(selection), [5]);
  assert.deepEqual(changes, [1, 2, 1]);
});

test("Shift chooses every file from the last one chosen, in either direction", () => {
  const { selection } = select();
  selection.toggle(four);
  selection.extendTo(two, FILES);
  assert.deepEqual(ids(selection), [4, 3, 2]);
  selection.extendTo(five, FILES);
  assert.deepEqual(ids(selection), [5, 4, 3, 2], "the starting file stays the same");
});

test("Shift with nothing to start from chooses only that file", () => {
  const { selection } = select();
  selection.extendTo(two, FILES);
  assert.deepEqual(ids(selection), [2]);
  selection.extendTo(one, [five, one]);
  assert.deepEqual(ids(selection), [2, 1], "the starting file is not in this list");
});

test("a download that is gone leaves the selection", () => {
  const { selection, changes } = select();
  selection.toggle(two);
  selection.toggle(one);
  selection.forget(1);
  selection.forget(9);
  assert.deepEqual(ids(selection), [2]);
  selection.extendTo(four, FILES);
  assert.deepEqual(ids(selection), [4, 2], "the starting file is gone too");
  assert.equal(changes.length, 4);
});

test("clearing an empty selection changes nothing", () => {
  const { selection, changes } = select();
  selection.clear();
  selection.toggle(one);
  selection.clear();
  assert.deepEqual(changes, [1, 0]);
  assert.equal(selection.size, 0);
});

test("counts the files in words", () => {
  assert.equal(describeSelection(1), "1 file selected");
  assert.equal(describeSelection(3), "3 files selected");
});
