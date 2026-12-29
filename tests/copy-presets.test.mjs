import assert from "node:assert/strict";
import { test } from "node:test";
import { acceptsWebsites, copyPresets, formatPreset } from "../extension/lib/copy-presets.js";

const files = [
  { path: "/tmp/Paper (1).pdf", website: "research.example", url: "https://research.example/paper?token=private" },
  { path: "/tmp/[data].csv", website: "" },
];

test("AI references and agent mentions preserve order and omit sources by default", () => {
  assert.equal(formatPreset(files, "ai"), "Reference files:\n- /tmp/Paper (1).pdf\n- /tmp/[data].csv");
  assert.equal(formatPreset(files, "ai", true), "Reference files:\n- /tmp/Paper (1).pdf (research.example)\n- /tmp/[data].csv");
  assert.equal(formatPreset(files, "agent"), "@/tmp/Paper (1).pdf\n@/tmp/[data].csv");
  assert.equal(formatPreset([files[0]], "plain"), files[0].path);
});

test("Markdown lists escape names and encode local links", () => {
  assert.equal(formatPreset(files, "markdown", true),
    "- [Paper (1).pdf](file:///tmp/Paper%20%281%29.pdf) (research.example)\n- [\\[data\\].csv](file:///tmp/%5Bdata%5D.csv)");
});

test("a website option never adds metadata to code, shell arguments or plain paths", () => {
  for (const [preset] of copyPresets(files)) {
    const text = formatPreset(files, preset, true);
    assert.equal(text.includes("research.example"), acceptsWebsites(preset));
    assert.ok(!text.includes("token"));
  }
  for (const website of ["https://example.com/?token=private", "example.com\nignored", "a@example.com"]) {
    assert.equal(formatPreset([{ path: "/file", website }], "ai", true), "Reference files:\n- /file");
  }
});

test("JSON arrays and Python lists keep quotes, backslashes and Unicode intact even for one file", () => {
  const paths = ['C:\\Users\\Ana\\資料.csv', '/tmp/"notes".txt', "/tmp/a'b"];
  for (const group of [paths, paths.slice(0, 1)]) {
    const entries = group.map(path => ({ path }));
    assert.deepEqual(JSON.parse(formatPreset(entries, "json")), group);
    assert.equal(formatPreset(entries, "python"), "paths = " + JSON.stringify(group, null, 2));
  }
});

test("terminal presets quote each argument and only offer drive conversions on Windows drives", () => {
  const choices = entries => copyPresets(entries).map(([key]) => key);
  assert.ok(!choices(files).includes("cmd"));
  const windows = [{ path: "C:\\My Files\\a.txt" }];
  assert.deepEqual(choices(windows).slice(-3), ["cmd", "wsl", "gitbash"]);
  assert.equal(formatPreset(windows, "wsl"), "'/mnt/c/My Files/a.txt'");
  const network = { path: "\\\\server\\files\\b.txt" };
  assert.equal(choices([...windows, network]).at(-1), "cmd");
  assert.equal(formatPreset(files, "posix"), "'/tmp/Paper (1).pdf' '/tmp/[data].csv'");
  assert.equal(formatPreset([{ path: "/a'b" }], "powershell"), "'/a''b'");
  assert.throws(() => formatPreset([{ path: "C:\\%temp%" }], "cmd"), RangeError);
});

test("one unsafe path blocks the entire preview", () => {
  for (const [preset] of copyPresets(files)) {
    for (const path of ["/a\nb", "/tmp/\u202Etxt.pdf"]) {
      assert.throws(() => formatPreset([...files, { path }], preset), RangeError);
    }
  }
  assert.throws(() => formatPreset([], "json"), RangeError);
  assert.throws(() => formatPreset(files, "unknown"), RangeError);
});
