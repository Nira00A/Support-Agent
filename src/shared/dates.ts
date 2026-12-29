/** Days are plain `YYYY-MM-DD` strings in the PC's local time. */
export type Day = string;

const pad = (n: number) => String(n).padStart(2, '0');

export function localDay(date: Date = new Date()): Day {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// Arithmetic runs in UTC so that clock changes never add or drop a day.
const toUtc = (day: Day) => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d);
};

export function addDays(day: Day, n: number): Day {
  return new Date(toUtc(day) + n * 86_400_000).toISOString().slice(0, 10);
}

export function daysBetween(from: Day, to: Day): number {
  return Math.round((toUtc(to) - toUtc(from)) / 86_400_000);
}

export function weekday(day: Day): number {
  return new Date(toUtc(day)).getUTCDay();
}

export function formatDay(day: Day, options: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }): string {
  return new Date(toUtc(day)).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });
}
