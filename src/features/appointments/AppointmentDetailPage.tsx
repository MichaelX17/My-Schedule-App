import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Clock,
  FolderKanban,
  Pencil,
  Trash2,
  User,
  XCircle,
} from "lucide-react";
import { PageLayout } from "@/components/layout/PageLayout";
import { DateTimeLocalPicker } from "@/components/shared/DateTimeLocalPicker";
import { Button } from "@/components/ui/button";
import { useClientsList } from "@/features/clients/hooks/useClients";
import { useServicesList } from "@/features/services/hooks/useServices";
import { formatDuration } from "@/features/services/validation";
import { useTranslation } from "@/i18n";
import { formatFriendlyTimeRange } from "@/lib/dateTimeFormat";
import { extractErrorMessage } from "@/services/business";
import { useThemeStore } from "@/stores/theme.store";
import { AppointmentFormDialog } from "./components/AppointmentFormDialog";
import {
  useAppointmentDetail,
  useCancelAppointment,
  useCompleteAppointment,
  useDeleteAppointment,
  useRescheduleAppointment,
  useSessionPlansList,
  useUpdateAppointment,
} from "./hooks/useAppointments";

export function AppointmentDetailPage() {
  const { t, language } = useTranslation();
  const { appointmentId } = useParams<{ appointmentId: string }>();
  const navigate = useNavigate();
  const use24Hour = useThemeStore((s) => s.timeFormat === "24h");
  const {
    data: appointment,
    isLoading,
    isError,
    error,
  } = useAppointmentDetail(appointmentId);
  const { data: clientsData } = useClientsList({ filter: "active", limit: 200 });
  const { data: servicesData } = useServicesList({ filter: "all" });
  const { data: plans = [] } = useSessionPlansList({});

  const updateAppointment = useUpdateAppointment();
  const rescheduleAppointment = useRescheduleAppointment();
  const completeAppointment = useCompleteAppointment();
  const cancelAppointment = useCancelAppointment();
  const deleteAppointment = useDeleteAppointment();

  const [editOpen, setEditOpen] = useState(false);
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [rescheduleStart, setRescheduleStart] = useState("");
  const [rescheduleEnd, setRescheduleEnd] = useState("");
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  if (isLoading) {
    return (
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full max-w-4xl p-6 sm:p-8">
          <p className="text-sm text-muted-foreground">
            {t("appointments.loadingAppointment")}
          </p>
        </div>
      </div>
    );
  }

  if (isError || !appointment) {
    return (
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full max-w-4xl p-6 sm:p-8 space-y-4">
          <Link
            to="/appointments"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4" />
            {t("appointments.backToAppointments")}
          </Link>
          <div
            role="alert"
            className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive"
          >
            {extractErrorMessage(error)}
          </div>
        </div>
      </div>
    );
  }

  const isScheduled = appointment.status === "scheduled";
  const isMissed = appointment.status === "missed";
  const canTakeAction = isScheduled || isMissed;
  const statusLabel =
    appointment.status === "completed"
      ? t("common.completed")
      : appointment.status === "cancelled"
        ? t("common.cancelled")
        : appointment.status === "missed"
          ? t("common.missed")
          : t("common.scheduled");

  const openReschedule = () => {
    setActionError(null);
    setRescheduleStart(appointment.start_local);
    setRescheduleEnd(appointment.end_local);
    setRescheduleOpen(true);
  };

  const handleRescheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    try {
      await rescheduleAppointment.mutateAsync({
        id: appointment.id,
        start_local: rescheduleStart,
        end_local: rescheduleEnd,
      });
      setRescheduleOpen(false);
    } catch (err) {
      setActionError(extractErrorMessage(err));
    }
  };

  const handleComplete = async () => {
    setActionError(null);
    try {
      await completeAppointment.mutateAsync(appointment.id);
    } catch (err) {
      setActionError(extractErrorMessage(err));
    }
  };

  const handleCancel = async () => {
    setActionError(null);
    try {
      await cancelAppointment.mutateAsync(appointment.id);
      setConfirmCancelOpen(false);
    } catch (err) {
      setActionError(extractErrorMessage(err));
    }
  };

  const handleDelete = async () => {
    setActionError(null);
    try {
      await deleteAppointment.mutateAsync(appointment.id);
      setConfirmDeleteOpen(false);
      navigate("/appointments", { replace: true });
    } catch (err) {
      setConfirmDeleteOpen(false);
      setActionError(extractErrorMessage(err));
    }
  };

  // Preserve any currently attached inactive services in the edit selector
  const existingServiceIds = new Set(
    appointment.services.map((s) => s.service_id)
  );
  const selectableServices = (servicesData?.items ?? []).filter(
    (s) => (s.is_active && !s.is_archived) || existingServiceIds.has(s.id)
  );

  return (
    <PageLayout
      maxWidth="4xl"
      header={
        <div className="space-y-3">
          <Link
            to="/appointments"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4" />
            {t("appointments.backToAppointments")}
          </Link>

          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-semibold tracking-tight">
                  {appointment.client_name}
                </h1>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    appointment.status === "missed"
                      ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                      : "bg-secondary text-secondary-foreground"
                  }`}
                >
                  {appointment.status === "completed" ? (
                    <CheckCircle2 className="size-3.5 text-primary" />
                  ) : appointment.status === "cancelled" ? (
                    <XCircle className="size-3.5 text-muted-foreground" />
                  ) : appointment.status === "missed" ? (
                    <AlertTriangle className="size-3.5" />
                  ) : (
                    <Clock className="size-3.5" />
                  )}
                  {statusLabel}
                </span>
              </div>
              <p className="text-sm text-muted-foreground">
                {formatFriendlyTimeRange(
                  appointment.start_local,
                  appointment.end_local,
                  { use24Hour, includeYear: true, language }
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canTakeAction && (
                <>
                  {isScheduled && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setEditOpen(true)}
                    >
                      <Pencil className="size-3.5" />
                      {t("common.edit")}
                    </Button>
                  )}
                  <Button variant="outline" size="sm" onClick={openReschedule}>
                    <CalendarClock className="size-3.5" />
                    {t("appointments.reschedule")}
                  </Button>
                  <Button
                    size="sm"
                    disabled={completeAppointment.isPending}
                    onClick={handleComplete}
                  >
                    <CheckCircle2 className="size-3.5" />
                    {t("appointments.markCompleted")}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setConfirmCancelOpen(true)}
                  >
                    <XCircle className="size-3.5" />
                    {t("common.cancel")}
                  </Button>
                </>
              )}
              <Button
                variant="destructive"
                size="sm"
                onClick={() => {
                  setActionError(null);
                  setConfirmDeleteOpen(true);
                }}
              >
                <Trash2 className="size-3.5" />
                {t("common.delete")}
              </Button>
            </div>
          </div>
        </div>
      }
    >

      {actionError && (
        <div
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {actionError}
        </div>
      )}

      <section className="rounded-xl border border-border bg-card p-6 space-y-4">
        <h2 className="text-base font-semibold">
          {t("appointments.appointmentDetails")}
        </h2>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="space-y-1">
            <dt className="text-xs font-medium text-muted-foreground inline-flex items-center gap-1.5">
              <User className="size-3.5" />
              {t("common.client")}
            </dt>
            <dd>
              <Link
                to={`/clients/${appointment.client_id}`}
                className="underline hover:text-primary"
              >
                {appointment.client_name}
              </Link>
              {appointment.client_is_archived && (
                <span className="ml-2 text-xs text-muted-foreground">
                  ({t("common.archived")})
                </span>
              )}
            </dd>
          </div>

          <div className="space-y-1">
            <dt className="text-xs font-medium text-muted-foreground inline-flex items-center gap-1.5">
              <FolderKanban className="size-3.5" />
              {t("appointments.sessionPlanLabel")}
            </dt>
            <dd>
              {appointment.session_plan_title ??
                t("appointments.singleAppointment")}
            </dd>
          </div>

          <div className="sm:col-span-2 space-y-1">
            <dt className="text-xs font-medium text-muted-foreground">
              {t("appointments.bookedServices")}
            </dt>
            <dd>
              <ul className="mt-1 space-y-1.5">
                {appointment.services.map((svc) => (
                  <li
                    key={svc.id}
                    className="flex items-center justify-between rounded-md border border-border bg-muted/20 px-3 py-2 text-sm"
                  >
                    <span className="font-medium">
                      {svc.service_name_snapshot}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {formatDuration(svc.duration_minutes_snapshot)}
                    </span>
                  </li>
                ))}
              </ul>
            </dd>
          </div>

          <div className="sm:col-span-2 space-y-1">
            <dt className="text-xs font-medium text-muted-foreground">
              {t("common.notes")}
            </dt>
            <dd className="whitespace-pre-wrap text-muted-foreground">
              {appointment.notes ?? t("common.noNotes")}
            </dd>
          </div>
        </dl>
      </section>

      {editOpen && (
        <AppointmentFormDialog
          open={editOpen}
          mode="edit"
          initialAppointment={appointment}
          clients={clientsData?.items ?? []}
          services={selectableServices}
          sessionPlans={plans}
          businessTimezone={appointment.timezone}
          isSubmitting={updateAppointment.isPending}
          onClose={() => setEditOpen(false)}
          onUpdate={async (input) => {
            await updateAppointment.mutateAsync(input);
          }}
        />
      )}

      {rescheduleOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reschedule-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <form
            onSubmit={handleRescheduleSubmit}
            className="w-full max-w-md rounded-xl border border-border bg-card p-6 text-card-foreground shadow-lg space-y-4"
          >
            <h2 id="reschedule-title" className="text-lg font-semibold">
              {t("appointments.rescheduleTitle")}
            </h2>
            <div className="space-y-3">
              <DateTimeLocalPicker
                id="reschedule-start"
                label={t("appointments.newStartDateTime")}
                value={rescheduleStart}
                onChange={setRescheduleStart}
                required
              />
              <DateTimeLocalPicker
                id="reschedule-end"
                label={t("appointments.newEndDateTime")}
                value={rescheduleEnd}
                onChange={setRescheduleEnd}
                required
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setRescheduleOpen(false)}
                disabled={rescheduleAppointment.isPending}
              >
                {t("common.cancel")}
              </Button>
              <Button type="submit" disabled={rescheduleAppointment.isPending}>
                {rescheduleAppointment.isPending
                  ? t("common.saving")
                  : t("appointments.reschedule")}
              </Button>
            </div>
          </form>
        </div>
      )}

      {confirmCancelOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-appt-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 text-card-foreground shadow-lg space-y-4">
            <h2 id="cancel-appt-title" className="text-lg font-semibold">
              {t("appointments.cancelApptTitle")}
            </h2>
            <p className="text-sm text-muted-foreground">
              {t("appointments.cancelApptBody")}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                onClick={() => setConfirmCancelOpen(false)}
                disabled={cancelAppointment.isPending}
              >
                {t("appointments.keepScheduled")}
              </Button>
              <Button
                variant="destructive"
                onClick={handleCancel}
                disabled={cancelAppointment.isPending}
              >
                {cancelAppointment.isPending
                  ? t("appointments.cancelling")
                  : t("appointments.cancelApptButton")}
              </Button>
            </div>
          </div>
        </div>
      )}

      {confirmDeleteOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-appt-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 text-card-foreground shadow-lg space-y-4">
            <h2 id="delete-appt-title" className="text-lg font-semibold">
              {t("appointments.permDeleteApptTitle")}
            </h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              {appointment.session_plan_title
                ? t("appointments.permDeleteApptDetailPlanWarning", {
                    plan: appointment.session_plan_title,
                  })
                : t("appointments.permDeleteApptBody")}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                onClick={() => setConfirmDeleteOpen(false)}
                disabled={deleteAppointment.isPending}
              >
                {t("appointments.keepAppointment")}
              </Button>
              <Button
                variant="destructive"
                onClick={handleDelete}
                disabled={deleteAppointment.isPending}
              >
                {deleteAppointment.isPending
                  ? t("common.deleting")
                  : t("appointments.deleteApptButton")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </PageLayout>
  );
}
