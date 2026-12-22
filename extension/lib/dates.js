const DAY = { month: "short", day: "numeric" };
const TIME = { hour: "numeric", minute: "2-digit" };
const formatters = new Map();

function formats(locale) {
  if (!formatters.has(locale)) {
    formatters.set(locale, {
      full: new Intl.DateTimeFormat(locale, { ...DAY, ...TIME }),
      day: new Intl.DateTimeFormat(locale, DAY),
      time: new Intl.DateTimeFormat(locale, TIME),
    });
  }
  return formatters.get(locale);
}

export const formatDate = (date, locale) => formats(locale).full.format(date);

export function formatShortDate(date, now = new Date(), locale = undefined) {
  const { time, day } = formats(locale);
  return (date.toDateString() === now.toDateString() ? time : day).format(date);
}
