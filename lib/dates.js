const MELBOURNE = "Australia/Melbourne";

/** Calendar date in Melbourne, YYYY-MM-DD. */
export function melbourneDate(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: MELBOURNE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function isIsoDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/** A certificate dated on today (Melbourne) is still current. */
export function isCurrentOn(expiryDate, now = new Date()) {
  if (!isIsoDate(expiryDate)) return false;
  return expiryDate >= melbourneDate(now);
}

export function addCalendarDays(isoDate, days) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  utc.setUTCDate(utc.getUTCDate() + days);
  return utc.toISOString().slice(0, 10);
}

export function formatWhen(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-AU", {
    timeZone: MELBOURNE,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}
