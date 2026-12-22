const SAVED_DURATION_MS = 5000;

const timeouts = new WeakMap();

function show(element, isSaved, ...content) {
  clearTimeout(timeouts.get(element));
  element.classList.toggle("is-saved", isSaved);
  element.replaceChildren(...content);
}

// Stays until something replaces it, so there is time to read a problem.
export const showMessage = (element, text) => show(element, false, text);

// Shows a green message with a small timer, then clears it.
export function showSaved(element, text) {
  const timer = document.createElement("span");
  timer.className = "timer";
  timer.style.animationDuration = `${SAVED_DURATION_MS}ms`;
  timer.setAttribute("aria-hidden", "true");

  show(element, true, text, timer);
  timeouts.set(element, setTimeout(() => show(element, false), SAVED_DURATION_MS));
}
