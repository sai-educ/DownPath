// Finds later copies of the same file. The earliest copy can be anywhere in the
// history, so remember each one and search again only for what is not known.
const COPY_NUMBER = / ?\(\d+\)(?=(\.\w+){0,2}$)/;
const COUNTER = String.raw`(?: ?\(\d+\))?`;

// Looking up more changed downloads than this costs more than starting again.
const MAX_UNCHECKED = 75;

export const escapePattern = (text) => text.replace(/[.*+?^$()|[\]\\]/g, "\\$&");

const baseName = ({ name }) => name.replace(COPY_NUMBER, "");

// Entries have a size only if the file exists and its size is known.
export const duplicateKey = (entry) => entry.fileSize + " " + baseName(entry);

export function duplicatePattern(entries) {
  const patterns = [...new Set(entries.map(baseName))].map((name) =>
    name.split(/(?=\.\w+(?:\.\w+)?$)/).map(escapePattern).join(COUNTER) + COUNTER,
  );
  return String.raw`(?:^|[/\\])(?:${patterns.join("|")})$`;
}

export const startedBefore = (a, b) =>
  a.startTime < b.startTime || (a.startTime === b.startTime && a.id < b.id);

export function createDuplicateIndex() {
  const originals = new Map(); // The earliest copy, by name and size.
  const unchecked = new Set(); // Changed downloads that no read has returned yet.

  const store = ({ id, path, startTime }, key) => originals.set(key, { id, path, startTime });

  return {
    applyChanges(changes) {
      for (const [key, { id }] of originals) {
        if (changes.has(id)) originals.delete(key);
      }
      for (const [id, erased] of changes) {
        if (erased) unchecked.delete(id);
        else unchecked.add(id);
      }
    },

    // A download that started first can finish last, and is then the original.
    see(entry) {
      unchecked.delete(entry.id);
      if (!entry.fileSize) return;
      const key = duplicateKey(entry);
      if (originals.has(key) && startedBefore(entry, originals.get(key))) store(entry, key);
    },

    // Only for the earliest copy in the whole history.
    learn(entry) {
      store(entry, duplicateKey(entry));
    },

    takeUnchecked() {
      if (unchecked.size > MAX_UNCHECKED) {
        originals.clear();
        unchecked.clear();
      }
      return [...unchecked];
    },

    // One entry for each name and size whose original is not known.
    findUnknown(entries) {
      const unknown = new Map();
      for (const entry of entries) {
        if (!entry.fileSize) continue;
        const key = duplicateKey(entry);
        if (!originals.has(key)) unknown.set(key, entry);
      }
      return [...unknown.values()];
    },

    isOriginal: (id) => originals.values().some((original) => original.id === id),

    // Returns the same entry when its label is already right.
    label(entry) {
      const original = entry.fileSize && originals.get(duplicateKey(entry));
      const isDuplicate = original ? original.path !== entry.path : Boolean(entry.fileSize && entry.isDuplicate);
      return isDuplicate === entry.isDuplicate ? entry : { ...entry, isDuplicate };
    },
  };
}
