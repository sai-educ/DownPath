// Shows the paths that DownPath remembers from earlier browser sessions, below
// this session's downloads. They are never shown in private windows.
import { REMEMBERED_KEYS, loadEarlier } from "./remembered.js";
import { filterEntries } from "./search-query.js";

const NOTHING = { start: async () => {}, setRoom() {}, hasRows: () => false };

// createRow makes the normal row of a file. onChange runs when the first row
// appears or the last one goes.
export function createEarlierList({ createRow, onChange }) {
  const list = document.getElementById("earlier");
  const title = document.getElementById("earlier-title");
  const search = document.getElementById("search"); // Only on the downloads page.
  if (!list || browser.extension.inIncognitoContext) return NOTHING;

  let entries = [];
  let room = 0; // How many rows fit. The popup has only a few.
  let shown = "";

  const hasRows = () => list.children.length > 0;

  function render() {
    const visible = filterEntries(entries, search?.value ?? "").slice(0, room);
    const ids = visible.map(({ id }) => id).join("\n");
    if (ids === shown) return;
    const hadRows = hasRows();
    shown = ids;
    list.replaceChildren(...visible.map(createRow));
    list.hidden = !visible.length;
    title.hidden = !visible.length;
    if (hadRows !== hasRows()) onChange();
  }

  async function load() {
    try {
      entries = await loadEarlier();
    } catch (error) {
      console.error(error); // This session's downloads still work.
      entries = [];
    }
    render();
  }

  browser.storage.local.onChanged.addListener((changes) => {
    if (REMEMBERED_KEYS.some((key) => changes[key])) return load();
  });
  search?.addEventListener("input", render);

  return {
    start: load,
    hasRows,
    setRoom(next) {
      if (room === next) return;
      room = next;
      render();
    },
  };
}
