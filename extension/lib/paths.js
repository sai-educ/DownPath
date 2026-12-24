// macOS and Linux paths start with "/". Windows paths start with a drive
// letter ("C:\") or, for network folders, with "\\".
export const isWindowsPath = (path) => !path.startsWith("/");

const DRIVE_LETTER = /^[a-z]:$/i;
const DRIVE_ROOT = /^[a-z]:\\$/i;

// Flag invisible controls even when a user chooses to copy the raw path.
export const hasHiddenControls = (path) =>
  /[\p{Cc}\p{Bidi_Control}\u2028\u2029\u200B\uFEFF]/u.test(path);

function shellArgument(path, format) {
  // cmd can expand environment variables inside quotes. PowerShell also
  // recognizes typographic quotes. Decline ambiguous input instead of guessing.
  if (
    hasHiddenControls(path) ||
    (format === "cmd" && /["%!]/.test(path)) ||
    (format === "powershell" && /[\u2018-\u201B]/.test(path))
  ) {
    throw new RangeError("Unsafe path for this shell");
  }
  if (format === "cmd") {
    // Programs read \" as a quote, not as the end of the argument.
    if (DRIVE_ROOT.test(path)) return path;
    return '"' + path + '"';
  }
  const escaped = path.replaceAll("'", format === "powershell" ? "''" : "'\\''");
  return "'" + escaped + "'";
}

// Keeps the colon in "C:", which must not be encoded.
const encodeSegment = (segment) =>
  DRIVE_LETTER.test(segment) ? segment : encodeURIComponent(segment);

function toFileUrl(path) {
  if (!isWindowsPath(path)) {
    return `file://${path.split("/").map(encodeURIComponent).join("/")}`;
  }
  const urlPath = path.split("\\").map(encodeSegment).join("/");
  const isNetworkPath = path.startsWith("\\\\");
  return isNetworkPath ? `file:${urlPath}` : `file:///${urlPath}`;
}

// A custom format is saved as this prefix and its text.
export const TEMPLATE_PREFIX = "template:";
export const PLACEHOLDER = /\{(path|name|folder|url|quoted)\}/g;

function fillTemplate(template, path) {
  if (hasHiddenControls(path)) throw new RangeError("Unsafe path for a custom format");
  const values = { path, ...splitPath(path), url: toFileUrl(path), quoted: JSON.stringify(path) };
  // In '{folder}/{name}', a name with the same quote would end the quoted text early.
  const quotes = template.replace(PLACEHOLDER, "").match(/["'`]/g) ?? [];
  const endsQuotes = (key) => quotes.some((quote) =>
    // {quoted} escapes the double quotes inside it.
    !(key === "quoted" && quote === '"') && values[key].includes(quote));
  return template.replace(PLACEHOLDER, (match, key) => {
    if (endsQuotes(key)) throw new RangeError("Unsafe path for these quotes");
    return values[key];
  });
}

const FORMATTERS = {
  plain: (path) => path,
  posix: shellArgument,
  powershell: shellArgument,
  cmd: shellArgument,
  url: toFileUrl,
};

export const PATH_FORMATS = Object.keys(FORMATTERS);

export function formatPath(path, format) {
  if (format.startsWith(TEMPLATE_PREFIX)) {
    return fillTemplate(format.slice(TEMPLATE_PREFIX.length), path);
  }
  if (!PATH_FORMATS.includes(format)) {
    throw new Error(`Unknown path format: ${format}`);
  }
  return FORMATTERS[format](path, format);
}

const escapeMarkdown = (text) => text.replace(/[\\`*_[\]<>]/g, "\\$&");

// A name with parentheses, such as "a(1).pdf", would end the link's address early.
const escapeParentheses = (url) => url.replaceAll("(", "%28").replaceAll(")", "%29");

export function toMarkdownLink(path) {
  if (hasHiddenControls(path)) throw new RangeError("Unsafe path for a link");
  return `[${escapeMarkdown(splitPath(path).name)}](${escapeParentheses(toFileUrl(path))})`;
}

export function splitPath(path) {
  const separator = isWindowsPath(path) ? "\\" : "/";
  const nameStart = path.lastIndexOf(separator) + 1;
  const folder = path.slice(0, nameStart - 1);
  const isRoot = folder === "" || DRIVE_LETTER.test(folder);

  return {
    name: path.slice(nameStart),
    folder: isRoot ? folder + separator : folder,
  };
}
