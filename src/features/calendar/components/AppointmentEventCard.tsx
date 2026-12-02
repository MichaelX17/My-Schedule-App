import { Link } from "react-router-dom";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FolderKanban,
  XCircle,
} from "lucide-react";
import type {
  AppointmentDetail,
  AppointmentStatus,
} from "@/services/appointments";
import { useTranslation } from "@/i18n";
import {
  formatFriendlyAppointmentTimeForDay,
  formatFriendlyTime,
} from "@/lib/dateTimeFormat";
import { useThemeStore } from "@/stores/theme.store";
import {
  extractLocalTime,
  formatAppointmentDuration,
} from "../utils/calendarDate";

interface StatusPresentation {
  label: string;
  shortLabel: string;
  icon: typeof Clock;
  cardClasses: string;
  badgeClasses: string;
  iconClasses: string;
}

function getStatusPresentation(
  status: AppointmentStatus,
  labels: {
    completed: string;
    done: string;
    cancelled: string;
    missed: string;
    scheduled: string;
  }
): StatusPresentation {
  switch (status) {
    case "completed":
      return {
        label: labels.completed,
        shortLabel: labels.done,
        icon: CheckCircle2,
        cardClasses:
          "border-l-[3px] border-l-emerald-500 bg-emerald-500/10 hover:bg-emerald-500/15 dark:bg-emerald-500/12 dark:hover:bg-emerald-500/20",
        badgeClasses:
          "bg-emerald-500/18 text-emerald-700 dark:text-emerald-300",
        iconClasses: "text-emerald-600 dark:text-emerald-400",
      };
    case "cancelled":
      return {
        label: labels.cancelled,
        shortLabel: labels.cancelled,
        icon: XCircle,
        cardClasses:
          "border-l-[3px] border-l-muted-foreground/50 bg-muted/60 hover:bg-muted/85 opacity-80",
        badgeClasses: "bg-muted text-muted-foreground",
        iconClasses: "text-muted-foreground",
      };
    case "missed":
      return {
        label: labels.missed,
        shortLabel: labels.missed,
        icon: AlertTriangle,
        cardClasses:
          "border-l-[3px] border-l-amber-500 bg-amber-500/10 hover:bg-amber-500/15 dark:bg-amber-500/12 dark:hover:bg-amber-500/20",
        badgeClasses: "bg-amber-500/18 text-amber-700 dark:text-amber-300",
        iconClasses: "text-amber-600 dark:text-amber-400",
      };
    case "scheduled":
    default:
      return {
        label: labels.scheduled,
        shortLabel: labels.scheduled,
        icon: Clock,
        cardClasses:
          "border-l-[3px] border-l-primary bg-secondary/70 hover:bg-accent/70",
        badgeClasses: "bg-primary/12 text-primary",
        iconClasses: "text-primary",
      };
  }
}

interface AppointmentEventCardProps {
  appointment: AppointmentDetail;
  dayYmd: string;
  variant?: "compact" | "standard" | "detailed";
}

export function AppointmentEventCard({
  appointment,
  dayYmd,
  variant = "standard",
}: AppointmentEventCardProps) {
  const { t, language } = useTranslation();
  const use24Hour = useThemeStore((s) => s.timeFormat === "24h");
  const status = getStatusPresentation(appointment.status, {
    completed: t("common.completed"),
    done: t("common.done"),
    cancelled: t("common.cancelled"),
    missed: t("common.missed"),
    scheduled: t("common.scheduled"),
  });
  const StatusIcon = status.icon;
  const timeLabel = formatFriendlyAppointmentTimeForDay(
    appointment,
    dayYmd,
    use24Hour,
    language
  );
  const startTime = formatFriendlyTime(
    extractLocalTime(appointment.start_local),
    use24Hour
  );
  const durationLabel = formatAppointmentDuration(appointment);
  const serviceSummary = appointment.services
    .map((s) => s.service_name_snapshot)
    .join(", ");

  const ariaLabel = `${timeLabel}, ${appointment.client_name}, ${serviceSummary || "Appointment"}, status ${status.label}`;
  const tooltipLines = [
    `[${status.label}] ${timeLabel}${durationLabel ? ` (${durationLabel})` : ""}`,
    `Client: ${appointment.client_name}`,
    serviceSummary ? `Services: ${serviceSummary}` : null,
    appointment.session_plan_title
      ? `Session Plan: ${appointment.session_plan_title}`
      : null,
    appointment.notes ? `Notes: ${appointment.notes}` : null,
  ].filter(Boolean);
  const tooltipText = tooltipLines.join("\n");

  if (variant === "compact") {
    return (
      <Link
        to={`/appointments/${appointment.id}`}
        aria-label={ariaLabel}
        title={tooltipText}
        className={`group block w-full min-w-0 overflow-hidden rounded-md px-1.5 py-1 xl:px-2 xl:py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${status.cardClasses}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-x-1 gap-y-0.5 min-w-0">
          <span className="inline-flex items-center gap-1 min-w-0 max-w-full">
            <StatusIcon
              className={`size-3 shrink-0 ${status.iconClasses}`}
              aria-hidden="true"
            />
            <span className="text-[11px] font-semibold leading-tight tabular-nums text-foreground/80 truncate">
              {startTime}
            </span>
          </span>
          {durationLabel && (
            <span className="text-[10px] leading-tight tabular-nums text-muted-foreground whitespace-nowrap shrink-0">
              {durationLabel}
            </span>
          )}
        </div>
        <p
          className={`mt-0.5 text-xs font-semibold leading-snug text-foreground truncate ${
            appointment.status === "cancelled" ? "line-through" : ""
          }`}
        >
          {appointment.client_name}
        </p>
        {serviceSummary && (
          <p className="text-[11px] leading-snug text-muted-foreground truncate">
            {serviceSummary}
          </p>
        )}
      </Link>
    );
  }

  if (variant === "standard") {
    return (
      <Link
        to={`/appointments/${appointment.id}`}
        aria-label={ariaLabel}
        title={tooltipText}
        className={`group block w-full min-w-0 overflow-hidden rounded-lg p-2 xl:p-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${status.cardClasses}`}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-1.5 gap-y-0.5 min-w-0">
          <span className="text-[11px] font-semibold leading-tight tabular-nums text-foreground/85 break-words min-w-0">
            {timeLabel}
          </span>
          {durationLabel && (
            <span className="text-[10px] font-medium leading-tight tabular-nums text-muted-foreground whitespace-nowrap shrink-0">
              {durationLabel}
            </span>
          )}
        </div>

        <p
          className={`mt-1 text-[13px] font-semibold leading-snug text-foreground line-clamp-2 break-words ${
            appointment.status === "cancelled" ? "line-through" : ""
          }`}
        >
          {appointment.client_name}
        </p>

        {serviceSummary && (
          <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground line-clamp-2 break-words">
            {serviceSummary}
          </p>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-1 min-w-0">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap max-w-full ${status.badgeClasses}`}
          >
            <StatusIcon className="size-2.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{status.shortLabel}</span>
          </span>
          {appointment.session_plan_title && (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-background/70 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground max-w-full min-w-0"
              title={appointment.session_plan_title}
            >
              <FolderKanban className="size-2.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{appointment.session_plan_title}</span>
            </span>
          )}
        </div>
      </Link>
    );
  }

  return (
    <Link
      to={`/appointments/${appointment.id}`}
      aria-label={ariaLabel}
      title={tooltipText}
      className={`group block w-full min-w-0 overflow-hidden rounded-lg p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${status.cardClasses}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold tabular-nums text-foreground/85 whitespace-nowrap">
              {timeLabel}
            </span>
            {durationLabel && (
              <span className="rounded-full bg-background/70 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-muted-foreground whitespace-nowrap">
                {durationLabel}
              </span>
            )}
          </div>
          <p
            className={`text-sm font-semibold leading-snug text-foreground mt-1 break-words ${
              appointment.status === "cancelled" ? "line-through" : ""
            }`}
          >
            {appointment.client_name}
            {appointment.client_is_archived && (
              <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                ({t("common.archived")})
              </span>
            )}
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap shrink-0 ${status.badgeClasses}`}
        >
          <StatusIcon className="size-3 shrink-0" aria-hidden="true" />
          <span>{status.label}</span>
        </span>
      </div>

      {appointment.services.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {appointment.services.map((svc) => (
            <span
              key={svc.id}
              className="inline-flex items-center gap-1 rounded-md bg-background/70 px-2 py-0.5 text-xs text-foreground/90"
            >
              <span>{svc.service_name_snapshot}</span>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                ({svc.duration_minutes_snapshot}m)
              </span>
            </span>
          ))}
        </div>
      )}

      {appointment.session_plan_title && (
        <div className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
          <FolderKanban className="size-3 shrink-0" aria-hidden="true" />
          <span className="truncate">{appointment.session_plan_title}</span>
        </div>
      )}

      {appointment.notes && (
        <p className="mt-1.5 text-xs text-muted-foreground line-clamp-2 break-words">
          {appointment.notes}
        </p>
      )}
    </Link>
  );
}
