import { copyNewestPath } from "./copy-newest.js";
import { startedBefore } from "./duplicates.js";

// Press the shortcut again within this time to copy the next older path.
const STEP_WINDOW_MS = 2000;

// Presses closer together than this come from a key that is held down.
const HELD_GAP_MS = 200;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The latest press in each window, which also keeps private windows separate.
// Its trail resolves to the files copied so far: the newest one, the current
// one and the position of the current one. It is null before the first copy.
const recent = new Map();

function remember(windowId, trail) {
  clearTimeout(recent.get(windowId)?.expiry);
  const expiry = setTimeout(() => recent.delete(windowId), STEP_WINDOW_MS);
  const press = { pressedAt: Date.now(), trail, expiry };
  recent.set(windowId, press);
  return press;
}

function findPosition(download, trail) {
  if (!trail) return 1;
  if (download && startedBefore(trail.newest, download)) return 1;
  return download?.id === trail.current.id ? trail.position : trail.position + 1;
}

async function copyStep(isPrivate, trail) {
  const { outcome, download } = await copyNewestPath(isPrivate, trail);
  const position = findPosition(download, trail);
  // After a failure, the next press tries the same file again.
  if (!["copied", "unsafe"].includes(outcome)) return { result: { outcome, position }, trail };
  const newest = position === 1 ? download : trail.newest;
  return { result: { outcome, position }, trail: { newest, current: download, position } };
}

// Resolves to the outcome and how far back the file is, where 1 is the newest.
// Resolves to nothing when the keys are only being held down.
export async function copyNextPath(windowId, isPrivate) {
  const previous = recent.get(windowId);
  const press = remember(windowId, previous?.trail ?? Promise.resolve(null));
  if (previous) {
    if (press.pressedAt - previous.pressedAt < HELD_GAP_MS) return undefined;
    // The first repeat of a held key looks like a second press until another
    // follows. That only matters once there is a file to step back from.
    const pause = wait(HELD_GAP_MS);
    if (await press.trail) await pause;
    if (recent.get(windowId) !== press) return undefined;
  }
  const step = press.trail.then((trail) => copyStep(isPrivate, trail));
  recent.set(windowId, { ...press, trail: step.then(({ trail }) => trail) });
  return (await step).result;
}
