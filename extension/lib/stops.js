// When downloads stopped. The browser does not say, so the background page
// notes it, and the lists offer to try again for a while afterwards.
const KEY = "stops";
const MAX_STOPS = 20;
export const RETRY_WINDOW_MS = 30 * 60 * 1000;

const isRecent = (stop, now) => Array.isArray(stop) && Number.isInteger(stop[0]) &&
  typeof stop[1] === "number" && stop[1] <= now && now - stop[1] < RETRY_WINDOW_MS;

const pickStops = (values, now) => (Array.isArray(values) ? values.filter((stop) => isRecent(stop, now)) : []);

// Tells a stop from a pause in what the browser says has changed. A paused
// download that is then canceled changes only its "paused".
export const hasStopped = ({ state, paused }) =>
  (state ? state.current === "interrupted" && !paused?.current : paused?.current === false);

// One change at a time, because each reads the list before it writes.
let writes = Promise.resolve();

function update(change, now) {
  const result = writes.then(async () => {
    const stops = pickStops((await browser.storage.session.get(KEY))[KEY], now);
    await browser.storage.session.set({ [KEY]: change(stops).slice(-MAX_STOPS) });
  });
  writes = result.catch(() => {});
  return result;
}

const without = (stops, id) => stops.filter(([key]) => key !== id);

export const rememberStop = (id, now = Date.now()) => update((stops) => [...without(stops, id), [id, now]], now);

export const forgetStop = (id, now = Date.now()) => update((stops) => without(stops, id), now);

// The IDs of the downloads that stopped a short while ago.
export async function loadRecentStops(now = Date.now()) {
  const stops = pickStops((await browser.storage.session.get(KEY))[KEY], now);
  return new Set(stops.map(([id]) => id));
}

export const STOPS_KEY = KEY;
