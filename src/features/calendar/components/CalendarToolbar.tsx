import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Plus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/i18n";
import type { AppointmentStatus } from "@/services/appointments";
import type { CalendarView } from "@/services/calendar";

interface CalendarToolbarProps {
  view: CalendarView;
  anchorDate: string;
  rangeHeading: string;
  timezone: string;
  statusFilter: AppointmentStatus | "all";
  onViewChange: (view: CalendarView) => void;
  onPrevious: () => void;
  onNext: () => void;
  onToday: () => void;
  onDateChange: (ymd: string) => void;
  onStatusFilterChange: (status: AppointmentStatus | "all") => void;
  onNewAppointment: () => void;
}

export function CalendarToolbar({
  view,
  anchorDate,
  rangeHeading,
  statusFilter,
  onViewChange,
  onPrevious,
  onNext,
  onToday,
  onDateChange,
  onStatusFilterChange,
  onNewAppointment,
}: CalendarToolbarProps) {
  const { t } = useTranslation();

  const viewOptions: { value: CalendarView; label: string }[] = [
    { value: "day", label: t("calendar.viewDay") },
    { value: "week", label: t("calendar.viewWeek") },
    { value: "month", label: t("calendar.viewMonth") },
    { value: "agenda", label: t("calendar.viewAgenda") },
  ];

  const statusOptions: { value: AppointmentStatus | "all"; label: string }[] = [
    { value: "all", label: t("calendar.allStatuses") },
    { value: "scheduled", label: t("common.scheduled") },
    { value: "missed", label: t("common.needsReview") },
    { value: "completed", label: t("common.completed") },
    { value: "cancelled", label: t("common.cancelled") },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {t("calendar.title")}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("calendar.subtitle")}
          </p>
        </div>

        <Button onClick={onNewAppointment}>
          <Plus className="size-4" />
          {t("common.newAppointment")}
        </Button>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-xl border border-border bg-card p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-md border border-border bg-background p-0.5">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8"
              onClick={onPrevious}
              aria-label={t("calendar.previousPeriod")}
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 px-2.5 text-xs font-medium"
              onClick={onToday}
            >
              {t("common.today")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8"
              onClick={onNext}
              aria-label={t("calendar.nextPeriod")}
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>

          <h2
            className="text-base font-semibold tracking-tight px-1"
            aria-live="polite"
          >
            {rangeHeading}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="relative inline-flex items-center">
            <CalendarIcon
              className="pointer-events-none size-3.5 text-muted-foreground absolute left-2.5"
              aria-hidden="true"
            />
            <input
              type="date"
              aria-label={t("calendar.selectDate")}
              value={anchorDate}
              onChange={(e) => {
                if (e.target.value) {
                  onDateChange(e.target.value);
                }
              }}
              className="h-8 rounded-md border border-input bg-background pl-8 pr-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </label>

          <select
            aria-label={t("calendar.filterByStatus")}
            value={statusFilter}
            onChange={(e) =>
              onStatusFilterChange(e.target.value as AppointmentStatus | "all")
            }
            className="h-8 rounded-md border border-input bg-background px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {statusOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <div
            role="group"
            aria-label="Calendar view"
            className="inline-flex items-center rounded-md border border-border bg-background p-0.5"
          >
            {viewOptions.map((opt) => {
              const active = view === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onViewChange(opt.value)}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    active
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground hover:bg-accent/60"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
