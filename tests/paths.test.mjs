import assert from "node:assert/strict";
import { test } from "node:test";

import { formatPath, splitPath, toMarkdownLink } from "../extension/lib/paths.js";

const SPLIT_CASES = [
  ["macOS path", "/Users/ana/Downloads/report.pdf", "report.pdf", "/Users/ana/Downloads"],
  ["Linux path with spaces", "/home/ana/My Files/a b.txt", "a b.txt", "/home/ana/My Files"],
  ["Unicode path", "/Users/ana/下载/résumé 📄.pdf", "résumé 📄.pdf", "/Users/ana/下载"],
  ["file in the root folder", "/report.pdf", "report.pdf", "/"],
  ["backslash in a macOS or Linux name", "/tmp/a\\b.txt", "a\\b.txt", "/tmp"],
  ["Windows path", "C:\\Users\\Ana\\Downloads\\report.pdf", "report.pdf", "C:\\Users\\Ana\\Downloads"],
  ["file in a Windows drive root", "D:\\report.pdf", "report.pdf", "D:\\"],
  ["Windows network path", "\\\\server\\share\\report.pdf", "report.pdf", "\\\\server\\share"],
];

for (const [label, path, name, folder] of SPLIT_CASES) {
  test(`splits a ${label} into name and folder`, () => {
    assert.deepEqual(splitPath(path), { name, folder });
  });
}

const FORMAT_CASES = [
  ["leaves a plain path unchanged", "plain", "/Users/ana/a b.pdf", "/Users/ana/a b.pdf"],
  ["quotes a macOS or Linux path with single quotes", "posix", "/Users/ana/a b.pdf", "'/Users/ana/a b.pdf'"],
  ["escapes single quotes in a macOS or Linux path", "posix", "/tmp/it's.pdf", "'/tmp/it'\\''s.pdf'"],
  ["quotes a Windows path with double quotes", "cmd", "C:\\My Files\\it's.pdf", '"C:\\My Files\\it\'s.pdf"'],
  ["makes a URL from a macOS or Linux path", "url", "/Users/ana/report.pdf", "file:///Users/ana/report.pdf"],
  ["encodes spaces and Unicode in a URL", "url", "/tmp/é 下.pdf", "file:///tmp/%C3%A9%20%E4%B8%8B.pdf"],
  ["encodes characters that have a meaning in a URL", "url", "/tmp/50% #1?.pdf", "file:///tmp/50%25%20%231%3F.pdf"],
  ["makes a URL from a Windows path", "url", "C:\\My Files\\a.pdf", "file:///C:/My%20Files/a.pdf"],
  ["makes a URL from a Windows network path", "url", "\\\\server\\share\\a b.pdf", "file://server/share/a%20b.pdf"],
];

for (const [label, format, path, expected] of FORMAT_CASES) {
  test(label, () => {
    assert.equal(formatPath(path, format), expected);
  });
}

test("PowerShell keeps dollar signs and apostrophes literal", () => {
  assert.equal(formatPath("C:\\Ana's $notes.pdf", "powershell"), "'C:\\Ana''s $notes.pdf'");
});

test("shell formats reject ambiguous controls and Command Prompt expansions", () => {
  for (const format of ["posix", "powershell", "cmd"]) {
    for (const name of ["two\nlines", "re\u202eport"]) {
      assert.throws(() => formatPath(name, format), /unsafe/i);
    }
  }
  for (const path of ["C:\\100%.pdf", "C:\\wow!.pdf", 'C:\\a"b']) {
    assert.throws(() => formatPath(path, "cmd"), /unsafe/i);
  }
});

test("rejects an unknown format", () => {
  assert.throws(() => formatPath("/tmp/a.pdf", "xml"), /Unknown path format: xml/);
});

test("Command Prompt leaves a drive root unquoted, because \\\" would escape the quote", () => {
  assert.equal(formatPath("D:\\", "cmd"), "D:\\");
  assert.equal(formatPath("D:\\My Files", "cmd"), '"D:\\My Files"');
});

test("makes a Markdown link that names keep intact", () => {
  assert.equal(toMarkdownLink("/tmp/a b.pdf"), "[a b.pdf](file:///tmp/a%20b.pdf)");
  assert.equal(toMarkdownLink("/tmp/[x]_(1).pdf"), "[\\[x\\]\\_(1).pdf](file:///tmp/%5Bx%5D_%281%29.pdf)");
  assert.equal(toMarkdownLink("C:\\My Files\\a.pdf"), "[a.pdf](file:///C:/My%20Files/a.pdf)");
  assert.throws(() => toMarkdownLink("/tmp/two\nlines.pdf"), RangeError);
});

const fill = (template, path) => formatPath(path, "template:" + template);

test("fills in a custom format", () => {
  assert.equal(fill("@{path}", "/tmp/a b.pdf"), "@/tmp/a b.pdf");
  assert.equal(fill("{name} in {folder}", "/tmp/a b.pdf"), "a b.pdf in /tmp");
  assert.equal(fill("<{url}>", "/tmp/a b.pdf"), "<file:///tmp/a%20b.pdf>");
  assert.equal(fill("open({quoted})", 'C:\\new "x".pdf'), 'open("C:\\\\new \\"x\\".pdf")');
  assert.equal(fill("${x} {other} {path}", "/a"), "${x} {other} /a");
});

test("a file name cannot add to a custom format", () => {
  assert.equal(fill("{path}|{name}", "/tmp/{name}$&.pdf"), "/tmp/{name}$&.pdf|{name}$&.pdf");
  assert.throws(() => fill("@{path}", "/tmp/two\nlines.pdf"), RangeError);
});

test("a custom format declines a path that would end its quotes", () => {
  assert.equal(fill("cat '{path}'", "/tmp/a b.pdf"), "cat '/tmp/a b.pdf'");
  assert.throws(() => fill("cat '{path}'", "/tmp/it's.pdf"), RangeError);
  assert.throws(() => fill('open("{path}")', '/tmp/a".pdf'), RangeError);
  assert.equal(fill('open("{path}")', "/tmp/it's.pdf"), 'open("/tmp/it\'s.pdf")');
  // The quotes do not have to touch the placeholder.
  for (const template of ["echo '{folder}/{name}'", "'@{path}'", "'{url}'", "'{quoted}'"]) {
    assert.throws(() => fill(template, "/tmp/a'$(id)'.pdf"), RangeError, template);
  }
  assert.equal(fill('open({quoted}, "r")', '/tmp/a".pdf'), 'open("/tmp/a\\".pdf", "r")');
});

const HOME_CASES = [
  ["/Users/ana/Downloads/a b.pdf", "~/Downloads/a b.pdf"],
  ["/home/ana/a.pdf", "~/a.pdf"],
  ["/Users/ana", "~"],
  ["C:\\Users\\Ana\\Downloads\\a.pdf", "~\\Downloads\\a.pdf"],
  ["d:\\users\\ana\\a.pdf", "~\\a.pdf"],
  // Not inside anyone's home folder.
  ["/Users/Shared/a.pdf", "/Users/Shared/a.pdf"],
  ["C:\\Users\\Public\\a.pdf", "C:\\Users\\Public\\a.pdf"],
  ["/tmp/a.pdf", "/tmp/a.pdf"],
  ["/Usersx/ana/a.pdf", "/Usersx/ana/a.pdf"],
  ["\\\\server\\Users\\ana\\a.pdf", "\\\\server\\Users\\ana\\a.pdf"],
];

for (const [path, expected] of HOME_CASES) {
  test(`writes ${path} from the home folder`, () => {
    assert.equal(formatPath(path, "home"), expected);
  });
}

test("WSL and Git Bash reach a Windows drive their own way, as one argument", () => {
  assert.equal(formatPath("C:\\Users\\Ana\\My file.pdf", "wsl"), "'/mnt/c/Users/Ana/My file.pdf'");
  assert.equal(formatPath("C:\\Users\\Ana\\My file.pdf", "gitbash"), "'/c/Users/Ana/My file.pdf'");
  assert.equal(formatPath("D:\\it's.pdf", "wsl"), "'/mnt/d/it'\\''s.pdf'");
  assert.equal(formatPath("C:\\", "gitbash"), "'/c/'");
});

test("WSL and Git Bash quote a macOS or Linux path like a POSIX shell", () => {
  for (const format of ["wsl", "gitbash"]) {
    assert.equal(formatPath("/home/ana/a b.pdf", format), "'/home/ana/a b.pdf'");
  }
});

test("WSL and Git Bash decline a network folder and hidden characters", () => {
  for (const format of ["wsl", "gitbash"]) {
    assert.throws(() => formatPath("\\\\server\\share\\a.pdf", format), /unsafe/i);
    assert.throws(() => formatPath("C:\\re\u202eport.pdf", format), /unsafe/i);
  }
});

test("a custom format can use the name without its extension, and the home path", () => {
  const path = "/Users/ana/Downloads/report.final.pdf";
  assert.equal(formatPath(path, "template:{stem}|{ext}|{home}"), "report.final|pdf|~/Downloads/report.final.pdf");
  assert.equal(formatPath("/tmp/.bashrc", "template:{stem}|{ext}"), ".bashrc|");
  assert.equal(formatPath("/tmp/README", "template:{stem}|{ext}"), "README|");
});

test("a custom format uses the size and the download link only when they are known", () => {
  const details = { size: "2.4 MB", source: "https://a.example/a.pdf?x=1" };
  assert.equal(formatPath("/tmp/a.pdf", "template:{name} ({size}) from {source}", details),
    "a.pdf (2.4 MB) from https://a.example/a.pdf?x=1");
  for (const template of ["{path} {size}", "{path} {source}"]) {
    assert.throws(() => formatPath("/tmp/a.pdf", "template:" + template), { name: "MissingDetailError" });
    assert.throws(() => formatPath("/tmp/a.pdf", "template:" + template, {}), RangeError);
  }
});

test("a download link cannot end the quotes around it", () => {
  const details = { source: "https://a.example/it's" };
  assert.throws(() => formatPath("/tmp/a.pdf", "template:'{source}' {path}", details), /quotes/);
  assert.equal(formatPath("/tmp/a.pdf", "template:<{source}> {path}", details), "<https://a.example/it's> /tmp/a.pdf");
});
