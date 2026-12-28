// Prints the changelog of the version in the manifest, for its GitHub release.
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const STORE_PAGE = "https://addons.mozilla.org/en-US/firefox/addon/downpath/";
const INSTALL_NOTE = `Get DownPath from [Firefox Add-ons](${STORE_PAGE}). ` +
  "This version appears there once Mozilla approves it.";

export function readNotes(changelog, version) {
  const sections = changelog.split(/^## /m).slice(1);
  const section = sections.find((text) => text.split("\n", 1)[0].trim() === version);
  const notes = section?.slice(section.indexOf("\n")).trim();
  if (!notes) throw new Error(`CHANGELOG.md has no notes for version ${version}.`);
  return notes;
}

async function printNotes() {
  const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");
  const [changelog, manifest] = await Promise.all(["CHANGELOG.md", "extension/manifest.json"].map(read));
  process.stdout.write(`${readNotes(changelog, JSON.parse(manifest).version)}\n\n${INSTALL_NOTE}\n`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await printNotes();
