// Works out how far a download is, how fast it is and how long it will take.
const UNITS = ["B", "KB", "MB", "GB", "TB"];
const UNIT_SIZE = 1024;

// The browser reports new amounts in bursts, so measure over several of them.
const SAMPLE_WINDOW_MS = 5000;
const MIN_SAMPLE_MS = 1000;

const MINUTE = 60;
const DAY = 24 * 60 * MINUTE;

// Moves to the next unit before a rounded number would have four digits.
function toUnit(bytes, unit = 0) {
  if (bytes < 999.5 || unit === UNITS.length - 1) return { value: bytes, unit: UNITS[unit] };
  return toUnit(bytes / UNIT_SIZE, unit + 1);
}

const formatNumber = (value) => value.toLocaleString(undefined, { maximumFractionDigits: value < 10 ? 1 : 0 });

export function formatBytes(bytes) {
  const { value, unit } = toUnit(bytes);
  return `${formatNumber(value)} ${unit}`;
}

function formatAmount(received, total) {
  const start = toUnit(received);
  const hasSameUnit = start.unit === toUnit(total).unit;
  return `${hasSameUnit ? formatNumber(start.value) : formatBytes(received)} of ${formatBytes(total)}`;
}

function formatTimeLeft(seconds) {
  if (seconds > DAY) return "More than a day left";
  if (Math.ceil(seconds) < MINUTE) return `${Math.ceil(seconds)} s left`;
  const totalMinutes = Math.round(seconds / MINUTE);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const parts = [hours && `${hours} h`, minutes && `${minutes} min`].filter(Boolean);
  return `${parts.join(" ")} left`;
}

// Websites do not always say how large a file is.
export const isSizeKnown = ({ total }) => total > 0;

// The speed is in bytes per second, or null when it is not known yet.
export function describeProgress({ received, total }, speed) {
  const speedText = speed === null ? "" : `${formatBytes(speed)}/s`;
  if (!isSizeKnown({ total })) {
    return { amount: formatBytes(received), speed: speedText, left: "Size unknown" };
  }
  if (received >= total) return { amount: "Finishing…", speed: "", left: "" };
  return {
    amount: formatAmount(received, total),
    speed: speedText,
    left: speed > 0 ? formatTimeLeft((total - received) / speed) : "",
  };
}

export function addSample(samples, sample) {
  // A download that started again has fewer bytes than before.
  if (samples.at(-1)?.received > sample.received) return [sample];
  return [...samples.filter(({ time }) => sample.time - time <= SAMPLE_WINDOW_MS), sample];
}

export function measureSpeed(samples) {
  if (!samples.length) return null;
  const [first, last] = [samples[0], samples.at(-1)];
  const elapsed = last.time - first.time;
  return elapsed < MIN_SAMPLE_MS ? null : (last.received - first.received) / (elapsed / 1000);
}

const sum = (numbers) => numbers.reduce((total, number) => total + number, 0);

// Returns a number from 0 to 1, or null when no size is known.
export function combineProgress(downloads) {
  const known = downloads.filter(isSizeKnown);
  if (!known.length) return null;
  const received = sum(known.map((download) => Math.min(download.received, download.total)));
  return received / sum(known.map(({ total }) => total));
}
