// Formats that apply to some file types only, such as "csv = pd.read_csv({quoted})".
// They take the place of the saved format when a path is copied or dragged.
import { isFileType } from "./file-types.js";
import { PATH_FORMATS, TEMPLATE_PREFIX } from "./paths.js";
import { findProblem, toFormat } from "./templates.js";

const MAX_RULES = 10;
const MAX_TYPES = 20;
const TYPE = /^[a-z0-9]{1,12}$/;
const EXAMPLE = "such as “csv = pd.read_csv({quoted})”";

// A format is one of the built-in names, such as "posix", or a custom format.
function readFormat(text) {
  if (PATH_FORMATS.includes(text)) return { format: text, problem: "" };
  return { format: toFormat(text), problem: findProblem(text) };
}

function readRule(line) {
  const split = line.indexOf("=");
  if (split === -1) {
    return { problem: `Write file types, an equals sign and a format, ${EXAMPLE}.` };
  }
  const types = [...new Set(line.slice(0, split).toLowerCase().split(/[\s,]+/).filter(Boolean)
    .map((type) => type.replace(/^\./, "")))];
  const text = line.slice(split + 1).trim();
  if (!types.length || !text) {
    return { problem: `“${line}” needs file types before the equals sign and a format after it.` };
  }
  const unknown = types.find((type) => !TYPE.test(type));
  if (unknown !== undefined) {
    return { problem: `“${unknown}” is not a file type. Use an extension such as pdf, or a kind such as image.` };
  }
  if (types.length > MAX_TYPES) {
    return { problem: `Keep each line to ${MAX_TYPES} file types or fewer.` };
  }
  const { format, problem } = readFormat(text);
  return problem ? { problem } : { rule: { types, format }, problem: "" };
}

// Reads one rule from each line, or says what to change.
export function readTypeFormats(text) {
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  if (lines.length > MAX_RULES) return { rules: [], problem: "Use no more than ten lines." };
  const results = lines.map(readRule);
  const problem = results.map((result) => result.problem).find(Boolean) ?? "";
  return problem ? { rules: [], problem } : { rules: results.map(({ rule }) => rule), problem };
}

const isFormat = (format) => PATH_FORMATS.includes(format) ||
  (typeof format === "string" && format.startsWith(TEMPLATE_PREFIX) && !findProblem(format.slice(TEMPLATE_PREFIX.length)));

const isRule = (rule) => Array.isArray(rule?.types) && rule.types.length > 0 && rule.types.length <= MAX_TYPES &&
  rule.types.every((type) => typeof type === "string" && TYPE.test(type)) && isFormat(rule.format);

// Keeps only valid rules, because stored values can come from another version.
export const pickTypeFormats = (values) =>
  Array.isArray(values) ? values.filter(isRule).slice(0, MAX_RULES).map(({ types, format }) => ({ types, format })) : [];

// The text of a rule, as it was written.
export const describeTypeFormat = ({ types, format }) =>
  `${types.join(" ")} = ${format.startsWith(TEMPLATE_PREFIX) ? format.slice(TEMPLATE_PREFIX.length) : format}`;

// The first matching rule wins. Without a saved format, nothing is copied at all.
export function chooseFormat(name, pathFormat, rules) {
  if (!pathFormat) return pathFormat;
  return rules.find(({ types }) => types.some((type) => isFileType(name, type)))?.format ?? pathFormat;
}
