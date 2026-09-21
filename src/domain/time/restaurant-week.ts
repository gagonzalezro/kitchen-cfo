// src/domain/time/restaurant-week.ts
// Kitchen CFO — Venue-local week arithmetic (pure, no I/O).
// Single helper for "the most recently completed week" per restaurant.
// Calendar-day math on YYYY-MM-DD strings is DST-safe by construction:
// no absolute-time arithmetic crosses a daylight-saving transition.

/** YYYY-MM-DD of an instant in a named timezone (DST-safe, pure). */
export function dayInTimeZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function addDaysYmd(ymd: string, days: number): string {
  // Noon-anchored so UTC date arithmetic never touches a DST edge.
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Monday..Sunday of the most recently completed week, in the venue's
 * timezone (E05/D12). If today is Sunday, the week ending today counts as
 * complete; on any other day it is the week ending last Sunday.
 */
export function getPriorWeekDates(
  timeZone: string,
  now: Date = new Date(),
): { weekStart: string; weekEnd: string } {
  const todayYmd = dayInTimeZone(now, timeZone);
  const weekday = new Date(`${todayYmd}T12:00:00Z`).getUTCDay(); // 0=Sun..6=Sat
  const daysBack = weekday === 0 ? 6 : weekday + 6;
  const weekStart = addDaysYmd(todayYmd, -daysBack);
  return { weekStart, weekEnd: addDaysYmd(weekStart, 6) };
}
