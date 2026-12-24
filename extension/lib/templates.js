// Custom path formats, such as "@{path}", which people write in the settings.
import { PLACEHOLDER, TEMPLATE_PREFIX, hasHiddenControls } from "./paths.js";

const MAX_TEMPLATES = 5;
const MAX_TEMPLATE_LENGTH = 200;

// {quoted} is inside double quotes when an odd number of them comes before it.
const isQuotedTwice = (template) => [...template.matchAll(/\{quoted\}/g)]
  .some(({ index }) => template.slice(0, index).split('"').length % 2 === 0);

export function findProblem(template) {
  if (template.length > MAX_TEMPLATE_LENGTH) {
    return `Keep each format to ${MAX_TEMPLATE_LENGTH} characters or fewer.`;
  }
  if (hasHiddenControls(template)) {
    return "A format contains hidden characters. Type it instead of pasting it.";
  }
  if (template.search(PLACEHOLDER) === -1) {
    return `“${template}” would copy the same text for every file. Add {path} or another placeholder.`;
  }
  if (isQuotedTwice(template)) {
    return `{quoted} adds its own quotes. Remove the double quotes around it in “${template}”.`;
  }
  return "";
}

export const isTemplate = (value) => typeof value === "string" && !findProblem(value);

export const toFormat = (template) => TEMPLATE_PREFIX + template;

// Keeps only valid formats, because stored values can come from another version.
export const pickTemplates = (values) =>
  Array.isArray(values) ? values.filter(isTemplate).slice(0, MAX_TEMPLATES) : [];

// Reads one format from each line, or says what to change.
export function readTemplates(text) {
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const templates = [...new Set(lines)];
  const problem = templates.length > MAX_TEMPLATES
    ? "Use no more than five formats."
    : templates.map(findProblem).find(Boolean) ?? "";
  return problem ? { templates: [], problem } : { templates, problem };
}
