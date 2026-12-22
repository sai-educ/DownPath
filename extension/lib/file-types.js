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

// Longer extensions do not fit on the icon.
const SHORT_EXTENSION = /^[a-z0-9]{1,4}$/;

export function getFileType(name) {
  const extension = name.includes(".") ? name.split(".").pop().toLowerCase() : "";
  return {
    label: SHORT_EXTENSION.test(extension) ? extension.toUpperCase() : "FILE",
    kind: KINDS.get(extension) ?? "other",
  };
}
