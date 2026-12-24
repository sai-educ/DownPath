// Reads what is typed into the search box. Words find file names. Filters such
// as "type:pdf", "site:example.com", "after:2026-12-01" and "before:today"
// narrow the list further.
import { isFileType } from "./file-types.js";

export const normalize = (text) => text.normalize("NFC").toLowerCase();

const FILTER = /^(type|site|after|before):(.*)$/i;
const ISO_DATE = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;
const DAYS_AGO = /^(\d{1,4})d$/;

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

// The start of a day in local time, as a number, or null.
function readDay(value, now) {
  const today = startOfDay(now);
  const daysAgo = { today: 0, yesterday: 1 }[value] ?? DAYS_AGO.exec(value)?.[1];
  if (daysAgo !== undefined) {
    return new Date(today.getFullYear(), today.getMonth(), today.getDate() - Number(daysAgo)).getTime();
  }
  const [, year, month, day] = ISO_DATE.exec(value) ?? [];
  if (!year) return null;
  const date = new Date(Number(year), month - 1, Number(day));
  // The 31st of a short month would quietly become a day in the next one.
  return date.getMonth() === month - 1 && date.getDate() === Number(day) ? date.getTime() : null;
}

const PROBLEMS = {
  type: (text) => `“${text}” needs a file type, such as type:pdf or type:image.`,
  site: (text) => `“${text}” needs a website, such as site:example.com.`,
  after: (text) => `DownPath cannot read the date in “${text}”. Use after:2026-12-31, after:today or after:7d.`,
  before: (text) => `DownPath cannot read the date in “${text}”. Use before:2026-12-31, before:today or before:7d.`,
};

// "after" includes its day and "before" does not, so that the two meet.
export function parseQuery(text, now = new Date()) {
  const query = { name: "", types: [], site: "", after: null, before: null, problem: "" };
  const words = [];
  for (const token of normalize(text).split(/\s+/).filter(Boolean)) {
    const [, key, value] = FILTER.exec(token) ?? [];
    if (!key) {
      words.push(token);
      continue;
    }
    const values = value.split(",").map((part) => part.replace(/^\./, "")).filter(Boolean);
    const day = key === "after" || key === "before" ? readDay(value, now) : null;
    if (key === "type" && values.length) query.types.push(...values);
    else if (key === "site" && value) query.site = value.replace(/^www\./, "");
    else if (day !== null) query[key] = day;
    else query.problem ||= PROBLEMS[key](token);
  }
  query.name = words.join(" ");
  return query;
}

export const isEmptyQuery = ({ name, types, site, after, before }) =>
  !name && !types.length && !site && after === null && before === null;

// A download in progress has no website yet, so it matches no site.
export function matchesQuery({ name, startTime, website = "" }, { name: wanted, types, site, after, before }) {
  if (wanted && !normalize(name).includes(wanted)) return false;
  if (types.length && !types.some((type) => isFileType(name, type))) return false;
  if (site && !website.includes(site)) return false;
  if (after === null && before === null) return true;
  const time = Date.parse(startTime);
  return (after === null || time >= after) && (before === null || time < before);
}

export function filterEntries(entries, text, now) {
  const query = parseQuery(text, now);
  return isEmptyQuery(query) ? entries : entries.filter((entry) => matchesQuery(entry, query));
}
