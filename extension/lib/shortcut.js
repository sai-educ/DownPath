export const COPY_LATEST_COMMAND = "copy-latest-path";
// The browser opens the popup itself when this command runs.
export const OPEN_POPUP_COMMAND = "_execute_action";

const MAX_MODIFIERS = 2;
const FUNCTION_KEY = /^F([1-9]|1[0-2])$/;
const NAMED_KEY = /^(Home|End|PageUp|PageDown|Space|Insert|Delete|Up|Down|Left|Right)$/;
const MODIFIER_KEY = /^(Control|Alt|AltGraph|Shift|Meta|OS)$/;
const PUNCTUATION_KEY_CODES = { 188: "Comma", 190: "Period" };

const MAC_NAMES = { MacCtrl: "Control", Ctrl: "Command", Alt: "Option" };

function readKey({ code, keyCode }) {
  // keyCode follows the keyboard's language, and gives the plain letter even
  // when Option would type a symbol.
  const character = PUNCTUATION_KEY_CODES[keyCode] ?? String.fromCharCode(keyCode);
  if (/^([A-Z0-9]|Comma|Period)$/.test(character)) {
    return character;
  }
  const name = code.replace(/^Arrow/, "");
  return FUNCTION_KEY.test(name) || NAMED_KEY.test(name) ? name : "";
}

function readModifiers({ ctrlKey, altKey, metaKey, shiftKey }, isMac) {
  return [
    ctrlKey && (isMac ? "MacCtrl" : "Ctrl"),
    altKey && "Alt",
    metaKey && isMac && "Command",
    shiftKey && "Shift",
  ].filter(Boolean);
}

function findProblem(key, modifiers, { metaKey }, isMac) {
  if (metaKey && !isMac) {
    return "The Windows or Super key cannot be used.";
  }
  if (!key) {
    return "That key cannot be used. Try a letter, a number or a function key.";
  }
  if (modifiers.length > MAX_MODIFIERS) {
    return `Use no more than two of these keys: ${isMac ? "Control, Option, Command, Shift" : "Ctrl, Alt, Shift"}.`;
  }
  if (FUNCTION_KEY.test(key)) {
    return "";
  }
  // On a Mac, Option with a letter types a symbol in text boxes instead.
  const required = isMac ? ["MacCtrl", "Command"] : ["Ctrl", "Alt"];
  if (modifiers.some((modifier) => required.includes(modifier))) {
    return "";
  }
  return `Include ${isMac ? "Control or Command" : "Ctrl or Alt"} in the shortcut.`;
}

// Turns a key press into a shortcut, or says why it cannot be one.
export function readShortcut(event, isMac) {
  if (MODIFIER_KEY.test(event.key)) {
    return { shortcut: "", problem: "" };
  }
  const key = readKey(event);
  const modifiers = readModifiers(event, isMac);
  const problem = findProblem(key, modifiers, event, isMac);
  return { shortcut: problem ? "" : [...modifiers, key].join("+"), problem };
}

export function describeShortcut(shortcut, isMac) {
  if (!shortcut) {
    return "Not set";
  }
  const toName = (part) => (isMac && MAC_NAMES[part]) || part;
  return shortcut.split("+").map(toName).join("+");
}

export async function getShortcut(command) {
  const commands = await browser.commands.getAll();
  return commands.find(({ name }) => name === command).shortcut;
}

// The browser accepts the same keys twice, and then only one command works.
export async function findConflict(command, shortcut) {
  if (!shortcut) return undefined;
  const commands = await browser.commands.getAll();
  return commands.find((other) => other.name !== command && other.shortcut === shortcut);
}

export function setShortcut(command, shortcut) {
  return browser.commands.update({ name: command, shortcut });
}

export function resetShortcut(command) {
  return browser.commands.reset(command);
}

export async function isMacOS() {
  const { os } = await browser.runtime.getPlatformInfo();
  return os === "mac";
}
