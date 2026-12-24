// Files of the same kind share a color. The colors are in download-list.css.
const EXTENSIONS_BY_KIND = {
  markdown: ["md", "markdown", "mdown", "mkd"],
  pdf: ["pdf"],
  document: ["doc", "docx", "odt", "rtf", "txt", "epub", "tex"],
  sheet: ["xls", "xlsx", "ods", "csv", "tsv"],
  slides: ["ppt", "pptx", "odp", "key"],
  image: ["png", "jpg", "jpeg", "gif", "webp", "avif", "heic", "svg", "bmp", "tif", "tiff", "psd"],
  media: ["mp3", "m4a", "wav", "flac", "ogg", "mp4", "m4v", "mov", "mkv", "webm", "avi"],
  archive: ["zip", "7z", "rar", "tar", "gz", "tgz", "bz2", "xz"],
  app: ["dmg", "pkg", "exe", "msi", "deb", "rpm", "iso", "xpi", "apk"],
  code: ["html", "htm", "css", "js", "ts", "json", "xml", "yaml", "yml", "py", "sh", "sql"],
};

const KINDS = new Map(
  Object.entries(EXTENSIONS_BY_KIND).flatMap(([kind, extensions]) =>
    extensions.map((extension) => [extension, kind]),
  ),
);

const WEB_PAGE_TYPES = ["text/html", "application/xhtml+xml"];

// Kinds that are never a web page. Websites often send the text files among
// them with the wrong type, so leave those out.
const OPAQUE_KINDS = new Set(["pdf", "document", "sheet", "slides", "image", "media", "archive", "app"]);
const TEXT_EXTENSIONS = new Set(["txt", "tex", "csv", "tsv", "svg"]);

export const getExtension = (name) => (name.includes(".") ? name.split(".").pop().toLowerCase() : "");

// A "PDF" that arrived as a web page is often a login or error page.
export function mayBeWebPage(name, mime) {
  const type = (mime ?? "").split(";")[0].trim().toLowerCase();
  const extension = getExtension(name);
  return WEB_PAGE_TYPES.includes(type) && OPAQUE_KINDS.has(KINDS.get(extension)) && !TEXT_EXTENSIONS.has(extension);
}

// A type is an extension, such as "png", or a whole kind, such as "image".
export function isFileType(name, type) {
  const extension = getExtension(name);
  return extension === type || KINDS.get(extension) === type;
}

// Longer extensions do not fit on the icon.
const SHORT_EXTENSION = /^[a-z0-9]{1,4}$/;

export function getFileType(name) {
  const extension = getExtension(name);
  return {
    label: SHORT_EXTENSION.test(extension) ? extension.toUpperCase() : "FILE",
    kind: KINDS.get(extension) ?? "other",
  };
}
