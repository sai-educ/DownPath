// macOS and Linux paths start with "/". Windows paths start with a drive
// letter ("C:\") or, for network folders, with "\\".
const isWindowsPath = (path) => !path.startsWith("/");

const DRIVE_LETTER = /^[a-z]:$/i;

function quote(path) {
  // Windows file names cannot contain double quotes, so nothing needs escaping.
  return isWindowsPath(path)
    ? `"${path}"`
    : `'${path.replaceAll("'", "'\\''")}'`;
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

const FORMATTERS = {
  plain: (path) => path,
  quoted: quote,
  url: toFileUrl,
};

export const PATH_FORMATS = Object.keys(FORMATTERS);

export function formatPath(path, format) {
  if (!PATH_FORMATS.includes(format)) {
    throw new Error(`Unknown path format: ${format}`);
  }
  return FORMATTERS[format](path);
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
