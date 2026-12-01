import { useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CalendarClock,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  FolderKanban,
  Plus,
  Users,
  XCircle,
} from "lucide-react";
import { PageLayout } from "@/components/layout/PageLayout";
import { Button } from "@/components/ui/button";
import { AppointmentFormDialog } from "@/features/appointments/components/AppointmentFormDialog";
import {
  useCompleteAppointment,
  useCreateAppointment,
  useSessionPlansList,
} from "@/features/appointments/hooks/useAppointments";
import { useClientsList } from "@/features/clients/hooks/useClients";
import { useDashboardSummary } from "@/features/reports/hooks/useReports";
import { useServicesList } from "@/features/services/hooks/useServices";
import { useTranslation } from "@/i18n";
import {
  formatFriendlyDate,
  formatFriendlyTimeRange,
  getTimeOfDayGreeting,
} from "@/lib/dateTimeFormat";
import type { AppointmentDetail } from "@/services/appointments";
import { extractErrorMessage } from "@/services/business";
import type { DashboardPeriod } from "@/services/reports";
import { useThemeStore } from "@/stores/theme.store";

function StatusPill({ status }: { status: AppointmentDetail["status"] }) {
  const { t } = useTranslation();
  if (status === "completed") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
        <CheckCircle2 className="size-3" aria-hidden="true" />
        {t("common.done")}
      </span>
    );
  }
  if (status === "cancelled") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
        <XCircle className="size-3" aria-hidden="true" />
        {t("common.cancelled")}
      </span>
    );
  }
  if (status === "missed") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
        <AlertTriangle className="size-3" aria-hidden="true" />
        {t("common.needsReview")}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary">
      <Clock className="size-3" aria-hidden="true" />
      {t("common.scheduled")}
    </span>
  );
}

interface AppointmentRowItemProps {
  appointment: AppointmentDetail;
  todayYmd: string;
  timeOnly?: boolean;
  use24Hour: boolean;
  onQuickComplete?: (id: string) => void;
  completingId?: string | null;
}

function AppointmentRowItem({
  appointment,
  todayYmd,
  timeOnly = false,
  use24Hour,
  onQuickComplete,
  completingId,
}: AppointmentRowItemProps) {
  const { t, language } = useTranslation();
  const servicesLabel = appointment.services
    .map((s) => s.service_name_snapshot)
    .join(", ");

  const timeLabel = formatFriendlyTimeRange(
    appointment.start_local,
    appointment.end_local,
    {
      todayYmd,
      timeOnly,
      use24Hour,
      language,
    }
  );

  const canQuickComplete =
    Boolean(onQuickComplete) && appointment.status === "scheduled";

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 py-3 hover:bg-accent/40 transition-colors">
      <Link
        to={`/appointments/${appointment.id}`}
        className="min-w-0 flex-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
      >
        <p className="text-xs font-medium tabular-nums text-primary">
          {timeLabel}
        </p>
        <p className="text-sm font-semibold truncate mt-0.5 text-foreground">
          {appointment.client_name}
        </p>
        {servicesLabel && (
          <p className="text-xs text-muted-foreground truncate">
            {servicesLabel}
          </p>
        )}
      </Link>

      <div className="flex items-center gap-2 shrink-0">
        {canQuickComplete && onQuickComplete ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 px-2.5 text-xs border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10 hover:text-emerald-800 dark:text-emerald-300 dark:hover:text-emerald-200"
            disabled={completingId === appointment.id}
            onClick={() => onQuickComplete(appointment.id)}
          >
            <Check className="size-3.5" />
            {completingId === appointment.id
              ? t("common.saving")
              : t("dashboard.markDone")}
          </Button>
        ) : (
          <StatusPill status={appointment.status} />
        )}
      </div>
    </div>
  );
}

export function DashboardPage() {
  const { t, language } = useTranslation();
  const [period, setPeriod] = useState<DashboardPeriod>("this_week");
  const [createApptOpen, setCreateApptOpen] = useState(false);
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [quickError, setQuickError] = useState<string | null>(null);

  const timeFormat = useThemeStore((s) => s.timeFormat);
  const use24Hour = timeFormat === "24h";

  const periodOptions: { value: DashboardPeriod; label: string }[] = [
    { value: "today", label: t("dashboard.periodToday") },
    { value: "this_week", label: t("dashboard.periodWeek") },
    { value: "this_month", label: t("dashboard.periodMonth") },
  ];

  const { data, isLoading, isError, error } = useDashboardSummary(period);
  const { data: clientsData } = useClientsList({
    filter: "active",
    limit: 200,
    offset: 0,
  });
  const { data: servicesData } = useServicesList({ filter: "active" });
  const { data: plans = [] } = useSessionPlansList({});
  const createAppointment = useCreateAppointment();
  const completeAppointment = useCompleteAppointment();

  const handleQuickComplete = async (id: string) => {
    setQuickError(null);
    setCompletingId(id);
    try {
      await completeAppointment.mutateAsync(id);
    } catch (err) {
      setQuickError(extractErrorMessage(err));
    } finally {
      setCompletingId(null);
    }
  };

  if (isError) {
    return (
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full max-w-6xl p-6 sm:p-8">
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-card p-4 text-sm text-destructive"
          >
            <AlertCircle className="size-4 mt-0.5 shrink-0" />
            <div>
              <p className="font-medium">{t("dashboard.unableToLoad")}</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {extractErrorMessage(error)}
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (isLoading || !data) {
    return (
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full max-w-6xl p-6 sm:p-8">
          <div className="rounded-xl border border-border bg-card py-16 text-center text-sm text-muted-foreground">
            {t("dashboard.loadingSchedule")}
          </div>
        </div>
      </div>
    );
  }

  const friendlyToday = formatFriendlyDate(data.today_local, {
    includeWeekday: true,
    long: true,
    includeYear: true,
    language,
  });

  const periodLabel =
    periodOptions.find((p) => p.value === period)?.label ??
    t("dashboard.periodWeek");

  const hasNeedsReview = data.needs_outcome_count > 0;

  return (
    <PageLayout
      maxWidth="6xl"
      header={
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              {getTimeOfDayGreeting(new Date(), language)}, {data.business_name}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {friendlyToday}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Summary period"
              className="inline-flex rounded-lg border border-border bg-muted/50 p-0.5"
            >
              {periodOptions.map((opt) => {
                const active = period === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setPeriod(opt.value)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? "bg-card text-foreground shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <Button onClick={() => setCreateApptOpen(true)}>
              <Plus className="size-4" />
              {t("common.newAppointment")}
            </Button>
          </div>
        </div>
      }
    >
      {quickError && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {quickError}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-border bg-card p-4 space-y-1.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-muted-foreground">
              {t("dashboard.kpiToday")}
            </p>
            <CalendarDays
              className="size-4 text-muted-foreground/70"
              aria-hidden="true"
            />
          </div>
          <p className="text-2xl font-semibold tabular-nums">
            {data.today_counts.total}
          </p>
          <p className="text-xs text-muted-foreground">
            {t("dashboard.kpiTodayDetail", {
              scheduled: data.today_counts.scheduled,
              completed: data.today_counts.completed,
            })}
            {data.today_counts.cancelled > 0
              ? t("dashboard.kpiTodayCancelled", {
                  cancelled: data.today_counts.cancelled,
                })
              : ""}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-4 space-y-1.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-muted-foreground">
              {t("dashboard.kpiUpcoming")}
            </p>
            <Clock
              className="size-4 text-muted-foreground/70"
              aria-hidden="true"
            />
          </div>
          <p className="text-2xl font-semibold tabular-nums">
            {data.upcoming_scheduled_count}
          </p>
          <p className="text-xs text-muted-foreground">
            {t("dashboard.kpiUpcomingDetail")}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-4 space-y-1.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-muted-foreground">
              {t("dashboard.kpiCompleted", { period: periodLabel })}
            </p>
            <CheckCircle2
              className="size-4 text-emerald-600/80 dark:text-emerald-400/80"
              aria-hidden="true"
            />
          </div>
          <p className="text-2xl font-semibold tabular-nums">
            {data.period_counts.completed}
          </p>
          <p className="text-xs text-muted-foreground">
            {t("dashboard.kpiCompletedDetail", {
              total: data.period_counts.total,
              word:
                data.period_counts.total === 1
                  ? t("dashboard.appointmentSingular")
                  : t("dashboard.appointmentPlural"),
            })}
          </p>
        </div>

        <div
          className={`rounded-xl border p-4 space-y-1.5 transition-colors ${
            hasNeedsReview
              ? "border-amber-500/50 bg-amber-500/8"
              : "border-border bg-card"
          }`}
        >
          <div className="flex items-center justify-between">
            <p
              className={`text-xs font-medium ${
                hasNeedsReview
                  ? "text-amber-800 dark:text-amber-300"
                  : "text-muted-foreground"
              }`}
            >
              {t("dashboard.kpiNeedsReview")}
            </p>
            <AlertTriangle
              className={`size-4 ${
                hasNeedsReview
                  ? "text-amber-600 dark:text-amber-400"
                  : "text-muted-foreground/70"
              }`}
              aria-hidden="true"
            />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-2xl font-semibold tabular-nums">
              {data.needs_outcome_count}
            </p>
            {hasNeedsReview && (
              <Link
                to="/appointments?status=missed"
                className="inline-flex items-center gap-1 rounded-md bg-amber-600/15 px-2 py-1 text-xs font-medium text-amber-800 hover:bg-amber-600/25 dark:text-amber-200 transition-colors"
              >
                {t("dashboard.reviewAction")}
                <ArrowRight className="size-3" />
              </Link>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {hasNeedsReview
              ? t("dashboard.kpiNeedsReviewPending")
              : t("dashboard.kpiNeedsReviewClear")}
          </p>
        </div>
      </div>

      {/* Today's Appointments & Upcoming Appointments */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section
          aria-label={t("dashboard.todaysSchedule")}
          className="rounded-xl border border-border bg-card overflow-hidden flex flex-col"
        >
          <div className="flex items-center justify-between border-b border-border bg-muted/35 px-4 py-3">
            <h2 className="text-sm font-semibold">
              {t("dashboard.todaysSchedule")}
            </h2>
            <Link
              to={`/calendar?view=day&date=${data.today_local}`}
              className="text-xs font-medium text-primary hover:underline"
            >
              {t("dashboard.openDayView")}
            </Link>
          </div>
          {data.today_appointments.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-10 px-6 text-center space-y-2.5">
              <div className="size-10 rounded-full bg-secondary flex items-center justify-center text-muted-foreground">
                <CalendarClock className="size-5" />
              </div>
              <div>
                <p className="text-sm font-medium">
                  {t("dashboard.noAppointmentsToday")}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {t("dashboard.noAppointmentsTodayHint")}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setCreateApptOpen(true)}
              >
                <Plus className="size-3.5" />
                {t("common.bookAppointment")}
              </Button>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {data.today_appointments.map((appt) => (
                <AppointmentRowItem
                  key={appt.id}
                  appointment={appt}
                  todayYmd={data.today_local}
                  timeOnly
                  use24Hour={use24Hour}
                  onQuickComplete={handleQuickComplete}
                  completingId={completingId}
                />
              ))}
            </div>
          )}
        </section>

        <section
          aria-label={t("dashboard.comingUpNext")}
          className="rounded-xl border border-border bg-card overflow-hidden flex flex-col"
        >
          <div className="flex items-center justify-between border-b border-border bg-muted/35 px-4 py-3">
            <h2 className="text-sm font-semibold">
              {t("dashboard.comingUpNext")}
            </h2>
            <Link
              to="/appointments"
              className="text-xs font-medium text-primary hover:underline"
            >
              {t("common.viewAll")}
            </Link>
          </div>
          {data.upcoming_appointments.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-10 px-6 text-center space-y-2">
              <div className="size-10 rounded-full bg-secondary flex items-center justify-center text-muted-foreground">
                <CalendarClock className="size-5" />
              </div>
              <p className="text-sm font-medium">{t("dashboard.noUpcoming")}</p>
              <p className="text-xs text-muted-foreground">
                {t("dashboard.noUpcomingHint")}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {data.upcoming_appointments.map((appt) => (
                <AppointmentRowItem
                  key={appt.id}
                  appointment={appt}
                  todayYmd={data.today_local}
                  use24Hour={use24Hour}
                />
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Compact business directory summary strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-5 text-muted-foreground">
          <Link
            to="/clients"
            className="inline-flex items-center gap-1.5 hover:text-foreground transition-colors"
          >
            <Users className="size-3.5 text-primary" aria-hidden="true" />
            <strong className="text-foreground tabular-nums">
              {data.active_clients_count}
            </strong>{" "}
            {data.active_clients_count === 1
              ? t("dashboard.activeClientSingular")
              : t("dashboard.activeClientPlural")}
          </Link>
          <Link
            to="/appointments?tab=plans"
            className="inline-flex items-center gap-1.5 hover:text-foreground transition-colors"
          >
            <FolderKanban
              className="size-3.5 text-primary"
              aria-hidden="true"
            />
            <strong className="text-foreground tabular-nums">
              {data.active_session_plans_count}
            </strong>{" "}
            {data.active_session_plans_count === 1
              ? t("dashboard.activePlanSingular")
              : t("dashboard.activePlanPlural")}
          </Link>
        </div>

        <div className="flex items-center gap-3">
          <Link
            to="/calendar"
            className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
          >
            <CalendarDays className="size-3.5" />
            {t("dashboard.openCalendar")}
          </Link>
          <Link
            to="/reports"
            className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
          >
            <BarChart3 className="size-3.5" />
            {t("dashboard.viewReports")}
          </Link>
        </div>
      </div>

      {createApptOpen && (
        <AppointmentFormDialog
          open={createApptOpen}
          mode="create"
          clients={clientsData?.items ?? []}
          services={servicesData?.items ?? []}
          sessionPlans={plans}
          businessTimezone={data.timezone}
          isSubmitting={createAppointment.isPending}
          onClose={() => setCreateApptOpen(false)}
          onCreate={async (input) => {
            await createAppointment.mutateAsync(input);
            setCreateApptOpen(false);
          }}
        />
      )}
    </PageLayout>
  );
}
