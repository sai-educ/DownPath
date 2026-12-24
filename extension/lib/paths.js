// macOS and Linux paths start with "/". Windows paths start with a drive
// letter ("C:\") or, for network folders, with "\\".
export const isWindowsPath = (path) => !path.startsWith("/");

const DRIVE_LETTER = /^[a-z]:$/i;
const DRIVE_ROOT = /^[a-z]:\\$/i;

// Flag invisible controls even when a user chooses to copy the raw path.
export const hasHiddenControls = (path) =>
  /[\p{Cc}\p{Bidi_Control}\u2028\u2029\u200B\uFEFF]/u.test(path);

// What "~" stands for. Shared folders are not anyone's home.
const POSIX_HOME = /^\/(?:Users|home)\/[^/]+(?=\/|$)/;
const WINDOWS_HOME = /^[a-z]:\\Users\\[^\\]+(?=\\|$)/i;
const SHARED_FOLDER = /[/\\](?:Shared|Public|Default)$/i;

// Leaves out the username. A path outside the home folder stays as it is.
export function toHomePath(path) {
  const home = (isWindowsPath(path) ? WINDOWS_HOME : POSIX_HOME).exec(path)?.[0];
  if (!home || SHARED_FOLDER.test(home)) return path;
  return "~" + path.slice(home.length);
}

const DRIVE_PATH = /^([a-z]):(?:\\|$)/i;

// WSL and Git Bash reach "C:\Users" as "/mnt/c/Users" and "/c/Users". A path
// from macOS or Linux is already written their way.
function toUnixDrivePath(path, prefix) {
  if (!isWindowsPath(path)) return path;
  const drive = DRIVE_PATH.exec(path)?.[1];
  // A network folder has no drive, so these shells cannot reach it this way.
  if (!drive) throw new RangeError("Unsafe path for this shell");
  return prefix + drive.toLowerCase() + path.slice(2).replaceAll("\\", "/");
}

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
export const PLACEHOLDER = /\{(path|name|folder|url|quoted|stem|ext|home|source|size)\}/g;

// A format asked for the size or the download link of a file that has none.
export class MissingDetailError extends RangeError {
  name = "MissingDetailError";
}

// "report.final.pdf" is "report.final" and "pdf". ".bashrc" has no extension.
export function splitName(name) {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? { stem: name.slice(0, dot), ext: name.slice(dot + 1) } : { stem: name, ext: "" };
}

// The details are the size and the download link, which only some files have.
function fillTemplate(template, path, { source, size } = {}) {
  if (hasHiddenControls(path)) throw new RangeError("Unsafe path for a custom format");
  const parts = splitPath(path);
  const values = {
    path, ...parts, ...splitName(parts.name), home: toHomePath(path),
    url: toFileUrl(path), quoted: JSON.stringify(path), source, size,
  };
  // In '{folder}/{name}', a name with the same quote would end the quoted text early.
  const quotes = template.replace(PLACEHOLDER, "").match(/["'`]/g) ?? [];
  const endsQuotes = (key) => quotes.some((quote) =>
    // {quoted} escapes the double quotes inside it.
    !(key === "quoted" && quote === '"') && values[key].includes(quote));
  return template.replace(PLACEHOLDER, (match, key) => {
    if (values[key] === undefined) throw new MissingDetailError(`This file has no ${key}`);
    if (endsQuotes(key)) throw new RangeError("Unsafe path for these quotes");
    return values[key];
  });
}

const FORMATTERS = {
  plain: (path) => path,
  home: toHomePath,
  posix: shellArgument,
  powershell: shellArgument,
  cmd: shellArgument,
  wsl: (path) => shellArgument(toUnixDrivePath(path, "/mnt/"), "posix"),
  gitbash: (path) => shellArgument(toUnixDrivePath(path, "/"), "posix"),
  url: toFileUrl,
};

export const PATH_FORMATS = Object.keys(FORMATTERS);

// Each of these makes one argument, so several can share a line.
const SHELL_FORMATS = ["posix", "powershell", "cmd", "wsl", "gitbash"];
export const isShellFormat = (format) => SHELL_FORMATS.includes(format);

export const usesSource = (format) => format.startsWith(TEMPLATE_PREFIX) && format.includes("{source}");

// WSL and Git Bash formats differ from POSIX shell only for a path on a drive.
export const hasDrive = (path) => isWindowsPath(path) && DRIVE_PATH.test(path);

export function formatPath(path, format, details) {
  if (format.startsWith(TEMPLATE_PREFIX)) {
    return fillTemplate(format.slice(TEMPLATE_PREFIX.length), path, details);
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
