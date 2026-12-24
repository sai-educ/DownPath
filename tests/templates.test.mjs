import assert from "node:assert/strict";
import { test } from "node:test";

import { isTemplate, readTemplates } from "../extension/lib/templates.js";

test("reads one format from each line", () => {
  assert.deepEqual(readTemplates("  @{path} \n\nopen({quoted})\r\n@{path}\n"), {
    templates: ["@{path}", "open({quoted})"], problem: "",
  });
  assert.deepEqual(readTemplates(" \n"), { templates: [], problem: "" });
});

test("explains what is wrong, and returns no formats", () => {
  const cases = [
    ["@{path}\nopen(file)", /“open\(file\)”.*\{path\}/],
    [["1", "2", "3", "4", "5", "6"].map((n) => n + "{path}").join("\n"), /five/],
    ["{path}" + "x".repeat(200), /200/],
    ["{path}\u202e", /hidden/],
    ['open("{quoted}")', /own quotes/],
  ];
  for (const [text, problem] of cases) {
    const result = readTemplates(text);
    assert.match(result.problem, problem);
    assert.deepEqual(result.templates, []);
  }
});

test("recognizes stored values that are not formats", () => {
  assert.equal(isTemplate("@{path}"), true);
  assert.equal(isTemplate("@{path}"), true); // The same answer every time.
  for (const value of ["plain", "", undefined, 5, { path: 1 }]) assert.equal(isTemplate(value), false);
});
