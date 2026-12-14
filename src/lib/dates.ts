import { TIMEZONES } from "./timezones";

// Calendar-day helpers. A "day" is an ISO string YYYY-MM-DD with no time
// zone attached; "today" is computed in the user's chosen timezone.

export type ISODate = string;

export function todayIn(tz: string): ISODate {
  // formatToParts avoids relying on a locale's date pattern.
  const fmt = (zone: string) => {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
    return `${get("year")}-${get("month")}-${get("day")}`;
  };
  try {
    return fmt(tz);
  } catch {
    return fmt("Europe/Berlin");
  }
}

function toUTC(d: ISODate): Date {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day));
}
function fromUTC(d: Date): ISODate {
  return d.toISOString().slice(0, 10);
}

export function addDays(d: ISODate, n: number): ISODate {
  const x = toUTC(d);
  x.setUTCDate(x.getUTCDate() + n);
  return fromUTC(x);
}

/** 0 = Sunday … 6 = Saturday */
export function weekday(d: ISODate): number {
  return toUTC(d).getUTCDay();
}

export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((toUTC(a).getTime() - toUTC(b).getTime()) / 86400000);
}

export function startOfWeek(d: ISODate, weekStartsOn: number): ISODate {
  const delta = (weekday(d) - weekStartsOn + 7) % 7;
  return addDays(d, -delta);
}

export function daysBetween(from: ISODate, to: ISODate): ISODate[] {
  const out: ISODate[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

export function isValidISODate(s: unknown): s is ISODate {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(toUTC(s).getTime()) && fromUTC(toUTC(s)) === s;
}

// Day/number formatting is done by hand rather than with Intl so the
// server (Node ICU) and every browser produce byte-identical text.
const MONTHS = {
  ar: ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
};
const WEEKDAYS = {
  ar: ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"],
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
};

/** "الثلاثاء، 8 ديسمبر 2026" / "Tuesday, 8 December 2026"; short: "8 Dec 2026". */
export function formatDay(d: ISODate, lang: string, style: "long" | "short" = "long"): string {
  const l = lang === "ar" ? "ar" : "en";
  const [y, m, day] = d.split("-").map(Number);
  const month = MONTHS[l][m - 1];
  if (style === "short") return `${day} ${l === "en" ? month.slice(0, 3) : month} ${y}`;
  return `${WEEKDAYS[l][weekday(d)]}${l === "ar" ? "،" : ","} ${day} ${month} ${y}`;
}

/** Thousands separators with Latin digits, independent of the runtime locale. */
export function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  const [int, frac] = String(Math.abs(Math.round(n * 100) / 100)).split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${n < 0 ? "-" : ""}${grouped}${frac ? "." + frac : ""}`;
}

/** Timezone options: the static list, plus the current value if it is not in it. */
export function timezoneOptions(current?: string): readonly string[] {
  return current && !TIMEZONES.includes(current) ? [current, ...TIMEZONES] : TIMEZONES;
}
