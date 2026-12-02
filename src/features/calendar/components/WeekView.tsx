import { useMemo } from "react";
import { useTranslation } from "@/i18n";
import type { AppointmentDetail } from "@/services/appointments";
import {
  enumerateDates,
  formatDayHeader,
  getAppointmentsForDay,
} from "../utils/calendarDate";
import { AppointmentEventCard } from "./AppointmentEventCard";

interface WeekViewProps {
  rangeStartYmd: string;
  rangeEndYmd: string;
  todayYmd: string;
  appointments: AppointmentDetail[];
  onSelectDay: (dayYmd: string) => void;
}

export function WeekView({
  rangeStartYmd,
  rangeEndYmd,
  todayYmd,
  appointments,
  onSelectDay,
}: WeekViewProps) {
  const { t, language } = useTranslation();
  const days = useMemo(
    () => enumerateDates(rangeStartYmd, rangeEndYmd),
    [rangeStartYmd, rangeEndYmd]
  );

  return (
    <section
      aria-label="Week schedule"
      className="rounded-xl border border-border bg-card overflow-hidden"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 min-[1180px]:grid-cols-7 -mr-px -mb-px">
        {days.map((dayYmd) => {
          const header = formatDayHeader(dayYmd, language);
          const isToday = dayYmd === todayYmd;
          const dayAppts = getAppointmentsForDay(appointments, dayYmd);

          return (
            <div
              key={dayYmd}
              className="flex flex-col min-w-0 min-h-[140px] min-[1180px]:min-h-[460px] border-r border-b border-border overflow-hidden"
            >
              <button
                type="button"
                onClick={() => onSelectDay(dayYmd)}
                aria-current={isToday ? "date" : undefined}
                aria-label={`Open day view for ${header.weekdayLong}, ${header.monthLong} ${header.dayNum}`}
                className={`flex items-center justify-between gap-1.5 px-2.5 py-2 xl:px-3 xl:py-2.5 text-left transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring shadow-[0_1px_0_rgb(128_128_128/0.12)] min-w-0 ${
                  isToday ? "bg-primary/8" : "bg-muted/25"
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      {header.weekdayShort}
                    </span>
                    {isToday && (
                      <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary whitespace-nowrap">
                        {t("common.today")}
                      </span>
                    )}
                  </div>
                  <div className="flex items-baseline gap-1 mt-0.5">
                    <span
                      className={`text-lg font-semibold leading-none tabular-nums ${
                        isToday ? "text-primary" : "text-foreground"
                      }`}
                    >
                      {header.dayNum}
                    </span>
                    <span className="text-[11px] text-muted-foreground truncate">
                      {header.monthShort}
                    </span>
                  </div>
                </div>

                {dayAppts.length > 0 && (
                  <span
                    className="rounded-full bg-secondary px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-secondary-foreground shrink-0"
                    title={`${dayAppts.length} ${dayAppts.length === 1 ? "appointment" : "appointments"}`}
                  >
                    {dayAppts.length}
                  </span>
                )}
              </button>

              <div className="flex-1 p-1.5 xl:p-2 space-y-1.5 xl:space-y-2 min-w-0 overflow-hidden">
                {dayAppts.length === 0 ? (
                  <p className="py-4 px-1 text-center text-xs text-muted-foreground/60 break-words">
                    {t("calendar.noSessions")}
                  </p>
                ) : (
                  dayAppts.map((appt) => (
                    <AppointmentEventCard
                      key={appt.id}
                      appointment={appt}
                      dayYmd={dayYmd}
                      variant="standard"
                    />
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
