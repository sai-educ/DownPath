// A page with the download list, for tests that run without a browser.
Object.defineProperty(globalThis, "navigator", { value: { clipboard: { writeText: async () => {} } } });

export function listPage(t, searchDownloads, { isPopup = false, active = [] } = {}) {
  const listeners = {};
  // Like a browser, call every listener of an event.
  const listen = (name, fn) => {
    const earlier = listeners[name];
    listeners[name] = earlier ? (...args) => Promise.all([earlier(...args), fn(...args)]) : fn;
  };
  const event = (name) => ({ addListener: (fn) => listen(name, fn) });
  const element = () => ({
    dataset: {}, contains(target) { return target === this; }, classList: { toggle() {}, remove() {} }, focus() {}, prepend() {}, append() {},
    setAttribute() {}, querySelector: () => element(), addEventListener() {},
  });
  const elements = {
    list: { ...element(), style: {}, getBoundingClientRect: () => ({ top: 0 }), children: [], replaceChildren(...rows) { this.children = rows; } },
    search: { ...element(), value: "", addEventListener: listen },
    "load-more": { ...element(), addEventListener: (_, fn) => { listeners.more = fn; } },
    message: element(), status: element(),
    active: { ...element(), children: [], replaceChildren(...rows) { this.children = rows; for (const row of rows) row.parentElement = this; } },
    "active-row": { content: { cloneNode: () => ({ firstElementChild: { ...element(), querySelector: () => ({ ...element(), style: { setProperty() {} } }) } }) } },
    "edit-formats": element(),
    selection: element(), "selection-count": element(), "clear-selection": element(), "preview-selected": element(),
    "copy-selected": { ...element(), addEventListener: (_, fn) => { listeners.copySelected = fn; } },
    format: { ...element(), querySelectorAll: () => [], append(...options) { this.added = options; }, addEventListener: (_, fn) => { listeners.format = fn; } },
    "show-cleared": { ...element(), addEventListener: (_, fn) => { listeners.showCleared = fn; } },
    row: { content: { cloneNode: () => ({ firstElementChild: element() }) } },
  };
  if (isPopup) {
    delete elements.search;
    delete elements["load-more"];
  } else {
    delete elements["show-cleared"];
  }
  globalThis.window = {
    innerHeight: 800,
    addEventListener: (name, cb) => { listeners[name] = cb; },
    requestAnimationFrame: fn => fn(),
  };
  globalThis.ResizeObserver = class { observe() {} };
  globalThis.document = {
    getElementById: (id) => elements[id], createElement: element, querySelector: () => null,
    addEventListener: listen,
    documentElement: element(),
  };
  globalThis.browser = {
    extension: { inIncognitoContext: false },
    downloads: {
      search: async (query) => {
        if (query.state === "interrupted") return [];
        return query.state === "in_progress" ? active : searchDownloads(query);
      },
      onCreated: event("create"), onChanged: event("change"), onErased: event("erase"),
    },
    storage: {
      local: { get: async () => ({}), onChanged: event("settings") },
      session: { get: async () => ({}), onChanged: event("icons") },
    },
    permissions: { contains: async () => false, onAdded: event("grant"), onRemoved: event("revoke") },
  };
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.after(() => { delete globalThis.browser; delete globalThis.document; delete globalThis.window; delete globalThis.ResizeObserver; });
  return { ...elements, listeners };
}

export const item = (id) => ({
  id, filename: "/tmp/Report" + id + ".txt", incognito: false, exists: true,
  state: "complete", startTime: new Date(1700000000000 - id).toISOString(), url: "https://news.example/file",
});

export const press = (key, extra) => ({ key, code: "", preventDefault() {}, ...extra });
export function recordCopies(t) {
  const copied = [];
  t.mock.method(navigator.clipboard, "writeText", async (text) => { copied.push(text); });
  return copied;
}
