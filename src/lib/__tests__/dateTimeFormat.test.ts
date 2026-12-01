import { describe, expect, it } from "vitest";
import {
  formatFriendlyDate,
  formatFriendlyDateTime,
  formatFriendlyHour,
  formatFriendlyTime,
  formatFriendlyTimeRange,
  formatFriendlyTimezone,
  getTimeOfDayGreeting,
} from "../dateTimeFormat";

describe("dateTimeFormat utilities", () => {
  it("formats 12-hour and 24-hour times accurately", () => {
    expect(formatFriendlyTime("00:00", false)).toBe("12:00 AM");
    expect(formatFriendlyTime("09:15", false)).toBe("9:15 AM");
    expect(formatFriendlyTime("12:00", false)).toBe("12:00 PM");
    expect(formatFriendlyTime("14:30", false)).toBe("2:30 PM");
    expect(formatFriendlyTime("14:30", true)).toBe("14:30");

    expect(formatFriendlyHour(9, false)).toBe("9 AM");
    expect(formatFriendlyHour(14, false)).toBe("2 PM");
    expect(formatFriendlyHour(14, true)).toBe("14:00");
  });

  it("formats relative and friendly calendar dates", () => {
    expect(formatFriendlyDate("2026-11-30", { todayYmd: "2026-11-30" })).toBe(
      "Today"
    );
    expect(formatFriendlyDate("2026-12-01", { todayYmd: "2026-11-30" })).toBe(
      "Tomorrow"
    );
    expect(formatFriendlyDate("2026-11-29", { todayYmd: "2026-11-30" })).toBe(
      "Yesterday"
    );
    expect(
      formatFriendlyDate("2026-11-30", { long: true, includeYear: true })
    ).toBe("Monday, November 30, 2026");
  });

  it("formats appointment time ranges cleanly in 12h and 24h modes", () => {
    expect(
      formatFriendlyTimeRange("2026-11-30T14:00", "2026-11-30T15:00", {
        todayYmd: "2026-11-30",
        timeOnly: true,
      })
    ).toBe("2:00 PM – 3:00 PM");

    expect(
      formatFriendlyTimeRange("2026-12-01T14:00", "2026-12-01T15:30", {
        todayYmd: "2026-11-30",
      })
    ).toBe("Tomorrow · 2:00 PM – 3:30 PM");

    expect(
      formatFriendlyDateTime("2026-11-30T09:00", { todayYmd: "2026-11-30" })
    ).toBe("Today at 9:00 AM");
  });

  it("humanizes IANA timezone labels and greetings", () => {
    expect(formatFriendlyTimezone("America/Santo_Domingo")).toBe(
      "Santo Domingo (America/Santo_Domingo)"
    );
    expect(formatFriendlyTimezone("UTC")).toBe("UTC (Universal Time)");

    expect(getTimeOfDayGreeting(new Date(2026, 10, 30, 9, 0))).toBe(
      "Good morning"
    );
    expect(getTimeOfDayGreeting(new Date(2026, 10, 30, 14, 0))).toBe(
      "Good afternoon"
    );
    expect(getTimeOfDayGreeting(new Date(2026, 10, 30, 19, 0))).toBe(
      "Good evening"
    );
  });
});
