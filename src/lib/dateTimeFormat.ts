import {
  addDays,
  formatDayHeader,
  isValidYmd,
} from "@/features/calendar/utils/calendarDate";
import type { AppLanguage } from "@/i18n/types";
import type { AppointmentDetail } from "@/services/appointments";

/**
 * Formats an `HH:MM` (24-hour) string into a human-friendly clock time.
 * Defaults to 12-hour format (e.g. `2:30 PM`), or `14:30` when `use24Hour` is true.
 */
export function formatFriendlyTime(
  hhmm: string,
  use24Hour = false
): string {
  const match = /^(\d{1,2}):(\d{2})/.exec(hhmm.trim());
  if (!match) return hhmm;
  const hour24 = Number(match[1]);
  const minute = match[2] ?? "00";
  if (Number.isNaN(hour24)) return hhmm;

  if (use24Hour) {
    return `${String(hour24).padStart(2, "0")}:${minute}`;
  }

  if (hour24 === 24 && minute === "00") {
    return "12:00 AM";
  }

  const normalized = ((hour24 % 24) + 24) % 24;
  const suffix = normalized >= 12 ? "PM" : "AM";
  const hour12 = normalized % 12 === 0 ? 12 : normalized % 12;
  return `${hour12}:${minute} ${suffix}`;
}

/**
 * Formats an integer hour (0–23) for calendar gutters (e.g. `9 AM` or `09:00`).
 */
export function formatFriendlyHour(hour: number, use24Hour = false): string {
  if (use24Hour) {
    return `${String(hour).padStart(2, "0")}:00`;
  }
  const normalized = ((hour % 24) + 24) % 24;
  const suffix = normalized >= 12 ? "PM" : "AM";
  const hour12 = normalized % 12 === 0 ? 12 : normalized % 12;
  return `${hour12} ${suffix}`;
}

/**
 * Formats a `YYYY-MM-DD` date into a readable human label in EN or ES.
 * Supports relative labels ("Today"/"Hoy", "Tomorrow"/"Mañana", "Yesterday"/"Ayer").
 */
export function formatFriendlyDate(
  ymd: string,
  options?: {
    todayYmd?: string;
    includeWeekday?: boolean;
    long?: boolean;
    includeYear?: boolean;
    language?: AppLanguage;
  }
): string {
  if (!isValidYmd(ymd)) return ymd;
  const {
    todayYmd,
    includeWeekday = true,
    long = false,
    includeYear = false,
    language = "en",
  } = options ?? {};

  if (todayYmd && isValidYmd(todayYmd)) {
    if (ymd === todayYmd) return language === "es" ? "Hoy" : "Today";
    if (ymd === addDays(todayYmd, 1))
      return language === "es" ? "Mañana" : "Tomorrow";
    if (ymd === addDays(todayYmd, -1))
      return language === "es" ? "Ayer" : "Yesterday";
  }

  const parts = formatDayHeader(ymd, language);
  const weekday = includeWeekday
    ? `${long ? parts.weekdayLong : parts.weekdayShort}, `
    : "";

  if (language === "es") {
    const month = long ? parts.monthLong.toLowerCase() : parts.monthShort;
    const year = includeYear ? ` de ${parts.year}` : "";
    return long
      ? `${weekday}${parts.dayNum} de ${month}${year}`
      : `${weekday}${parts.dayNum} ${month}${includeYear ? `, ${parts.year}` : ""}`;
  }

  const month = long ? parts.monthLong : parts.monthShort;
  const year = includeYear ? `, ${parts.year}` : "";
  return `${weekday}${month} ${parts.dayNum}${year}`;
}

/**
 * Formats a business-local timestamp (`YYYY-MM-DDTHH:MM`) into a friendly date + time label.
 */
export function formatFriendlyDateTime(
  localDateTime: string,
  options?: {
    todayYmd?: string;
    use24Hour?: boolean;
    includeYear?: boolean;
    language?: AppLanguage;
  }
): string {
  const [ymd = "", timePart = ""] = localDateTime.split("T");
  const lang = options?.language ?? "en";
  if (!isValidYmd(ymd)) return localDateTime.replace("T", " ");
  const dateStr = formatFriendlyDate(ymd, {
    todayYmd: options?.todayYmd,
    includeWeekday: true,
    includeYear: options?.includeYear,
    language: lang,
  });
  const timeStr = formatFriendlyTime(timePart.slice(0, 5), options?.use24Hour);
  return lang === "es" ? `${dateStr} a las ${timeStr}` : `${dateStr} at ${timeStr}`;
}

/**
 * Formats a start/end business-local pair (`YYYY-MM-DDTHH:MM`) into a clean range.
 */
export function formatFriendlyTimeRange(
  startLocal: string,
  endLocal: string,
  options?: {
    todayYmd?: string;
    use24Hour?: boolean;
    timeOnly?: boolean;
    includeYear?: boolean;
    language?: AppLanguage;
  }
): string {
  const [startYmd = "", startHm = ""] = startLocal.split("T");
  const [endYmd = "", endHm = ""] = endLocal.split("T");
  const use24 = options?.use24Hour ?? false;
  const lang = options?.language ?? "en";

  const startTime = formatFriendlyTime(startHm.slice(0, 5), use24);
  const endTime = formatFriendlyTime(endHm.slice(0, 5), use24);

  if (options?.timeOnly && startYmd === endYmd) {
    return `${startTime} – ${endTime}`;
  }

  if (startYmd === endYmd && isValidYmd(startYmd)) {
    const dateLabel = formatFriendlyDate(startYmd, {
      todayYmd: options?.todayYmd,
      includeWeekday: true,
      includeYear: options?.includeYear,
      language: lang,
    });
    return `${dateLabel} · ${startTime} – ${endTime}`;
  }

  const startDate = formatFriendlyDate(startYmd, {
    todayYmd: options?.todayYmd,
    includeWeekday: true,
    includeYear: options?.includeYear,
    language: lang,
  });
  const endDate = formatFriendlyDate(endYmd, {
    todayYmd: options?.todayYmd,
    includeWeekday: true,
    includeYear: options?.includeYear,
    language: lang,
  });
  return `${startDate}, ${startTime} – ${endDate}, ${endTime}`;
}

/**
 * Formats the display time label of an appointment within a specific local day.
 */
export function formatFriendlyAppointmentTimeForDay(
  appt: AppointmentDetail,
  dayYmd: string,
  use24Hour = false,
  language: AppLanguage = "en"
): string {
  const startDate = appt.start_local.slice(0, 10);
  const endDate = appt.end_local.slice(0, 10);
  const startTime = formatFriendlyTime(appt.start_local.slice(11, 16), use24Hour);
  const endTime = formatFriendlyTime(appt.end_local.slice(11, 16), use24Hour);
  const midnight = language === "es" ? "Medianoche" : "Midnight";
  const allDay = language === "es" ? "Todo el día" : "All day";

  if (startDate === dayYmd && endDate === dayYmd) {
    return `${startTime} – ${endTime}`;
  }
  if (startDate === dayYmd && endDate > dayYmd) {
    return `${startTime} – ${midnight}`;
  }
  if (startDate < dayYmd && endDate === dayYmd) {
    return `${midnight} – ${endTime}`;
  }
  return allDay;
}

/**
 * Formats an ISO UTC timestamp (e.g. backup `created_at_utc`) in the user's local readable date/time.
 */
export function formatFriendlyUtcTimestamp(
  utcIso: string | null | undefined,
  use24Hour = false,
  language: AppLanguage = "en"
): string {
  if (!utcIso) return language === "es" ? "Fecha no disponible" : "Date unavailable";
  const dt = new Date(utcIso);
  if (Number.isNaN(dt.getTime())) return utcIso;

  const locale = language === "es" ? "es-ES" : "en-US";
  try {
    const datePart = new Intl.DateTimeFormat(locale, {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(dt);
    const timePart = new Intl.DateTimeFormat(locale, {
      hour: "numeric",
      minute: "2-digit",
      hour12: !use24Hour,
    }).format(dt);
    return language === "es"
      ? `${datePart} a las ${timePart}`
      : `${datePart} at ${timePart}`;
  } catch {
    return utcIso.replace("T", " ").slice(0, 16);
  }
}

/**
 * Turns a raw IANA timezone identifier like `"America/Santo_Domingo"` into
 * a human-friendly label like `"Santo Domingo (America/Santo_Domingo)"`.
 */
export function formatFriendlyTimezone(iana: string): string {
  const cleaned = iana.trim();
  if (!cleaned || cleaned === "UTC") return "UTC (Universal Time)";
  const parts = cleaned.split("/");
  const city = (parts[parts.length - 1] ?? cleaned).replace(/_/g, " ");
  return `${city} (${cleaned})`;
}

/**
 * Returns a calm time-of-day greeting for the Home screen in EN or ES.
 */
export function getTimeOfDayGreeting(
  now = new Date(),
  language: AppLanguage = "en"
): string {
  const hour = now.getHours();
  if (language === "es") {
    if (hour < 12) return "Buenos días";
    if (hour < 18) return "Buenas tardes";
    return "Buenas noches";
  }
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}
