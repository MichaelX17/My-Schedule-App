import { useMemo } from "react";
import { CalendarClock } from "lucide-react";
import type { AppointmentDetail } from "@/services/appointments";
import { useTranslation } from "@/i18n";
import { formatFriendlyHour } from "@/lib/dateTimeFormat";
import { useThemeStore } from "@/stores/theme.store";
import {
  extractLocalDate,
  extractLocalMinutes,
  formatDayHeader,
  getAppointmentsForDay,
} from "../utils/calendarDate";
import { AppointmentEventCard } from "./AppointmentEventCard";

interface DayViewProps {
  dayYmd: string;
  todayYmd: string;
  appointments: AppointmentDetail[];
}

export function DayView({ dayYmd, todayYmd, appointments }: DayViewProps) {
  const { t, language } = useTranslation();
  const use24Hour = useThemeStore((s) => s.timeFormat === "24h");
  const dayAppointments = useMemo(
    () => getAppointmentsForDay(appointments, dayYmd),
    [appointments, dayYmd]
  );

  // Determine hour range: default 07:00..21:00, expanding if any appointment is earlier/later.
  const { startHour, endHour, byHour } = useMemo(() => {
    let minH = 7;
    let maxH = 21;
    const grouped = new Map<number, AppointmentDetail[]>();

    for (const appt of dayAppointments) {
      const apptStartDate = extractLocalDate(appt.start_local);
      const startMinutes =
        apptStartDate < dayYmd ? 0 : extractLocalMinutes(appt.start_local);
      const hour = Math.floor(startMinutes / 60);
      if (hour < minH) minH = hour;
      if (hour > maxH) maxH = hour;
      const list = grouped.get(hour) ?? [];
      list.push(appt);
      grouped.set(hour, list);
    }

    return { startHour: minH, endHour: maxH, byHour: grouped };
  }, [dayAppointments, dayYmd]);

  const hours = useMemo(() => {
    const result: number[] = [];
    for (let h = startHour; h <= endHour; h += 1) {
      result.push(h);
    }
    return result;
  }, [startHour, endHour]);

  const isToday = dayYmd === todayYmd;
  const header = formatDayHeader(dayYmd, language);
  const scheduledCount = dayAppointments.filter(
    (a) => a.status === "scheduled"
  ).length;
  const completedCount = dayAppointments.filter(
    (a) => a.status === "completed"
  ).length;

  return (
    <section
      aria-label="Day schedule"
      className="rounded-xl border border-border bg-card overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 bg-muted/30 px-4 py-3 shadow-[0_1px_0_rgb(128_128_128/0.12)]">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold">
            {header.weekdayShort}, {header.monthShort} {header.dayNum}
          </span>
          {isToday && (
            <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-primary">
              {t("common.today")}
            </span>
          )}
        </div>
        <span className="text-xs text-muted-foreground tabular-nums">
          {dayAppointments.length}{" "}
          {dayAppointments.length === 1
            ? t("dashboard.appointmentSingular")
            : t("dashboard.appointmentPlural")}
          {dayAppointments.length > 0 && (
            <>
              {" · "}
              {scheduledCount} {t("common.scheduled").toLowerCase()} ·{" "}
              {completedCount} {t("common.completed").toLowerCase()}
            </>
          )}
        </span>
      </div>

      {dayAppointments.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 px-6 text-center">
          <CalendarClock className="size-8 text-muted-foreground/60 mb-2" />
          <p className="text-sm font-medium">{t("calendar.noAppointmentsDay")}</p>
          <p className="text-xs text-muted-foreground mt-1">
            {t("calendar.noAppointmentsDayHint")}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-border">
          {hours.map((hour) => {
            const slotItems = byHour.get(hour) ?? [];
            const hourLabel = formatFriendlyHour(hour, use24Hour);
            return (
              <div
                key={hour}
                className="grid grid-cols-[72px_1fr] min-h-12"
              >
                <div className="border-r border-border px-3 py-2 text-right text-xs font-medium tabular-nums text-muted-foreground bg-muted/15">
                  {hourLabel}
                </div>
                <div className="p-2 min-w-0">
                  {slotItems.length > 0 && (
                    <div
                      className={`grid gap-2 ${
                        slotItems.length > 1
                          ? "grid-cols-1 lg:grid-cols-2"
                          : "grid-cols-1"
                      }`}
                    >
                      {slotItems.map((appt) => (
                        <AppointmentEventCard
                          key={appt.id}
                          appointment={appt}
                          dayYmd={dayYmd}
                          variant="detailed"
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
