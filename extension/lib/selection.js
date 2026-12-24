// The files chosen to copy together. Command-click or Control-click chooses
// one more file, and Shift-click every file from the last one chosen.
export function createSelection(onChange) {
  let chosen = new Map(); // The entries, by ID.
  let anchor = null; // The file that a Shift-click starts from.

  function set(next, nextAnchor) {
    chosen = next;
    anchor = nextAnchor;
    onChange();
  }

  function toggle(entry) {
    const next = new Map(chosen);
    if (!next.delete(entry.id)) next.set(entry.id, entry);
    set(next, entry.id);
  }

  return {
    get size() {
      return chosen.size;
    },
    has: (id) => chosen.has(id),
    toggle,

    // Takes the files in the order that the list shows them.
    extendTo(entry, entries) {
      const from = entries.findIndex(({ id }) => id === anchor);
      const to = entries.findIndex(({ id }) => id === entry.id);
      if (from === -1 || to === -1) {
        toggle(entry);
        return;
      }
      const range = entries.slice(Math.min(from, to), Math.max(from, to) + 1);
      set(new Map([...chosen, ...range.map((item) => [item.id, item])]), anchor);
    },

    // The download is gone, so there is no path to copy.
    forget(id) {
      if (!chosen.has(id)) return;
      set(new Map([...chosen].filter(([key]) => key !== id)), anchor === id ? null : anchor);
    },

    clear() {
      if (chosen.size) set(new Map(), null);
    },

    // Newest first, like the list.
    list: () => [...chosen.values()].sort((a, b) => Date.parse(b.startTime) - Date.parse(a.startTime)),
  };
}

export const describeSelection = (size) => (size === 1 ? "1 file selected" : `${size} files selected`);
