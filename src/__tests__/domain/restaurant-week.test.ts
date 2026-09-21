import { describe, expect, it } from "vitest";
import { dayInTimeZone, getPriorWeekDates } from "@/domain/time/restaurant-week";

describe("E05: venue-local completed week", () => {
  it("selects Monday..Sunday of the last completed week in Sydney", () => {
    // Wednesday 2026-09-23 10:00 Sydney → prior week Mon 14 – Sun 20 Sep.
    expect(getPriorWeekDates("Australia/Sydney", new Date("2026-09-23T00:00:00Z"))).toEqual({
      weekStart: "2026-09-14",
      weekEnd: "2026-09-20",
    });
  });

  it("Sunday counts its own ending week as complete", () => {
    // Sunday 2026-09-20 12:00 Sydney → Mon 14 – Sun 20 Sep.
    expect(getPriorWeekDates("Australia/Sydney", new Date("2026-09-20T02:00:00Z"))).toEqual({
      weekStart: "2026-09-14",
      weekEnd: "2026-09-20",
    });
  });

  it("uses the venue day, not the UTC day (midnight-edge fix)", () => {
    // Monday 2026-09-21 00:30 UTC is still Sunday 20 Sep 10:30 in Sydney.
    // Venue-local: Sunday counts its ending week (Mon 14 – Sun 20) as complete.
    // The old runtime-local helper saw "Monday" and picked Mon 07 – Sun 13.
    expect(getPriorWeekDates("Australia/Sydney", new Date("2026-09-21T00:30:00Z"))).toEqual({
      weekStart: "2026-09-14",
      weekEnd: "2026-09-20",
    });
  });

  it("is stable across the AEDT start boundary (Sun 2026-10-04 clocks jump)", () => {
    // Monday 2026-10-05 00:30 UTC = Monday 11:30 Sydney (AEDT, UTC+11).
    // Completed week Mon 28 Sep – Sun 04 Oct regardless of the DST jump.
    expect(getPriorWeekDates("Australia/Sydney", new Date("2026-10-05T00:30:00Z"))).toEqual({
      weekStart: "2026-09-28",
      weekEnd: "2026-10-04",
    });
    expect(dayInTimeZone(new Date("2026-10-04T14:30:00Z"), "Australia/Sydney")).toBe("2026-10-05");
  });

  it("Monday morning Sydney resolves the week that ended yesterday", () => {
    // Monday 2026-09-21 08:00 Sydney (Sun 20 Sep 22:00 UTC).
    expect(getPriorWeekDates("Australia/Sydney", new Date("2026-09-20T22:00:00Z"))).toEqual({
      weekStart: "2026-09-14",
      weekEnd: "2026-09-20",
    });
  });
});
