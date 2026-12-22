const DAY = { month: "short", day: "numeric" };
const TIME = { hour: "numeric", minute: "2-digit" };

export const formatDate = (date, locale) => date.toLocaleString(locale, { ...DAY, ...TIME });

// For small spaces: the time for today's files, the date for older ones.
export function formatShortDate(date, now = new Date(), locale = undefined) {
  const isToday = date.toDateString() === now.toDateString();
  return date.toLocaleString(locale, isToday ? TIME : DAY);
}
