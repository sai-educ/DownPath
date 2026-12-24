import assert from "node:assert/strict";
import { test } from "node:test";

import { chooseFormat, describeTypeFormat, pickTypeFormats, readTypeFormats } from "../extension/lib/type-formats.js";

const RULES = [
  { types: ["csv", "tsv"], format: "template:pd.read_csv({quoted})" },
  { types: ["image"], format: "template:![{name}]({url})" },
  { types: ["sh"], format: "posix" },
];

test("reads one rule from each line", () => {
  const text = " csv, .TSV = pd.read_csv({quoted}) \n\nimage = ![{name}]({url})\nsh=posix\n";
  assert.deepEqual(readTypeFormats(text), { rules: RULES, problem: "" });
  assert.deepEqual(readTypeFormats(" \n"), { rules: [], problem: "" });
});

test("keeps an equals sign that belongs to the format", () => {
  const { rules } = readTypeFormats("py = path = {quoted}");
  assert.deepEqual(rules, [{ types: ["py"], format: "template:path = {quoted}" }]);
});

test("explains what is wrong, and returns no rules", () => {
  const cases = [
    ["csv pd.read_csv({quoted})", /equals sign/],
    ["= {path}", /file types before/],
    ["csv =", /format after/],
    ["c/sv = {path}", /“c\/sv” is not a file type/],
    ["csv = open(file)", /\{path\}/],
    ["csv = {path}\n".repeat(11), /ten lines/],
    [Array.from({ length: 21 }, (_, i) => "t" + i).join(" ") + " = {path}", /20 file types/],
  ];
  for (const [text, problem] of cases) {
    const result = readTypeFormats(text);
    assert.match(result.problem, problem);
    assert.deepEqual(result.rules, []);
  }
});

test("the first rule for a file's extension or kind replaces the saved format", () => {
  assert.equal(chooseFormat("data.CSV", "plain", RULES), "template:pd.read_csv({quoted})");
  assert.equal(chooseFormat("photo.jpeg", "plain", RULES), "template:![{name}]({url})");
  assert.equal(chooseFormat("run.sh", "plain", RULES), "posix");
  assert.equal(chooseFormat("report.pdf", "url", RULES), "url");
  assert.equal(chooseFormat("README", "url", RULES), "url");
});

test("no rule applies while the saved format is unavailable", () => {
  assert.equal(chooseFormat("data.csv", "", RULES), "");
});

test("keeps only the stored rules that are still valid", () => {
  const stored = [...RULES, { types: [], format: "plain" }, { types: ["pdf"], format: "xml" },
    { types: ["pdf"], format: "template:no placeholder" }, { types: ["a b"], format: "plain" }, null, "csv = {path}"];
  assert.deepEqual(pickTypeFormats(stored), RULES);
  assert.deepEqual(pickTypeFormats("csv = {path}"), []);
  assert.deepEqual(pickTypeFormats(undefined), []);
});

test("writes a rule back as it was typed", () => {
  assert.deepEqual(RULES.map(describeTypeFormat),
    ["csv tsv = pd.read_csv({quoted})", "image = ![{name}]({url})", "sh = posix"]);
});
