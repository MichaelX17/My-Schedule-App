import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  X,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/i18n";
import { formatFriendlyTimeRange } from "@/lib/dateTimeFormat";
import type { AppointmentDetail } from "@/services/appointments";
import { useThemeStore } from "@/stores/theme.store";
import {
  useAcknowledgeMissedAppointments,
  useCancelAppointment,
  useCompleteAppointment,
  useUnacknowledgedMissedAppointments,
} from "../hooks/useAppointments";

export function MissedAppointmentsModal() {
  const { t, language } = useTranslation();
  const navigate = useNavigate();
  const use24Hour = useThemeStore((s) => s.timeFormat === "24h");
  const { data: missedAppointments = [] } =
    useUnacknowledgedMissedAppointments();
  const acknowledge = useAcknowledgeMissedAppointments();
  const completeAppt = useCompleteAppointment();
  const cancelAppt = useCancelAppointment();

  const isOpen = missedAppointments.length > 0;

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !acknowledge.isPending) {
        void acknowledge.mutateAsync(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, acknowledge]);

  if (!isOpen) return null;

  const busy =
    acknowledge.isPending || completeAppt.isPending || cancelAppt.isPending;

  const handleOpenAppointment = async (appt: AppointmentDetail) => {
    try {
      await acknowledge.mutateAsync([appt.id]);
    } catch {
      // Navigate even if acknowledge fails transiently.
    }
    navigate(`/appointments/${appt.id}`);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="missed-appointments-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
    >
      <div className="w-full max-w-xl max-h-[85vh] flex flex-col rounded-xl border border-amber-500/40 bg-card text-card-foreground shadow-xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="size-9 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <AlertTriangle className="size-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="missed-appointments-modal-title"
                className="text-base font-semibold truncate"
              >
                {missedAppointments.length === 1
                  ? t("appointments.missedOneTitle")
                  : t("appointments.missedManyTitle", {
                      count: missedAppointments.length,
                    })}
              </h2>
              <p className="text-xs text-muted-foreground">
                {t("appointments.missedSubtitle")}
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={busy}
            onClick={() => void acknowledge.mutateAsync(null)}
            aria-label={t("appointments.acknowledgeClose")}
          >
            <X className="size-4" />
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {missedAppointments.map((appt) => (
            <div
              key={appt.id}
              className="rounded-lg border border-border bg-muted/30 p-3.5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="text-sm font-semibold">
                    {appt.client_name}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                    <AlertTriangle className="size-3" aria-hidden="true" />
                    {t("common.missed")}
                  </span>
                  {appt.session_plan_title && (
                    <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] text-muted-foreground">
                      {appt.session_plan_title}
                    </span>
                  )}
                </div>
              </div>

              <p className="text-xs text-muted-foreground">
                {formatFriendlyTimeRange(appt.start_local, appt.end_local, {
                  use24Hour,
                  language,
                })}{" "}
                ·{" "}
                {appt.services.map((s) => s.service_name_snapshot).join(", ")}
              </p>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void handleOpenAppointment(appt)}
                >
                  <CalendarClock className="size-3.5" />
                  {t("appointments.openReschedule")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void completeAppt.mutateAsync(appt.id)}
                >
                  <CheckCircle2 className="size-3.5" />
                  {t("appointments.markCompleted")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => void cancelAppt.mutateAsync(appt.id)}
                >
                  <XCircle className="size-3.5" />
                  {t("common.cancel")}
                </Button>
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border px-5 py-3.5 shrink-0 bg-muted/20">
          <p className="text-xs text-muted-foreground">
            {t("appointments.missedFooter")}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void acknowledge.mutateAsync(null)}
          >
            {t("appointments.acknowledgeClose")}
          </Button>
        </div>
      </div>
    </div>
  );
}
