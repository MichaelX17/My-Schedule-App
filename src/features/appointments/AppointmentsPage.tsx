import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  Archive,
  CalendarClock,
  CheckCircle2,
  Clock,
  FolderKanban,
  Plus,
  Search,
  Trash2,
  XCircle,
} from "lucide-react";
import { PageLayout } from "@/components/layout/PageLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useClientsList } from "@/features/clients/hooks/useClients";
import { useOnboardingStatus } from "@/features/onboarding/hooks/useBusinessProfile";
import { useServicesList } from "@/features/services/hooks/useServices";
import { useTranslation } from "@/i18n";
import {
  formatFriendlyDateTime,
  formatFriendlyTimeRange,
} from "@/lib/dateTimeFormat";
import type {
  AppointmentDetail,
  AppointmentStatus,
  SessionPlanSummary,
} from "@/services/appointments";
import { extractErrorMessage } from "@/services/business";
import { useThemeStore } from "@/stores/theme.store";
import { AppointmentFormDialog } from "./components/AppointmentFormDialog";
import { SessionPlanFormDialog } from "./components/SessionPlanFormDialog";
import {
  useAppointmentsList,
  useArchiveSessionPlan,
  useCreateAppointment,
  useCreateSessionPlanWithAppointments,
  useDeleteAppointment,
  useDeleteSessionPlan,
  useSessionPlansList,
} from "./hooks/useAppointments";

const VALID_STATUSES: (AppointmentStatus | "all")[] = [
  "scheduled",
  "missed",
  "completed",
  "cancelled",
  "all",
];

export function AppointmentsPage() {
  const { t, language } = useTranslation();
  const [searchParams] = useSearchParams();
  const use24Hour = useThemeStore((s) => s.timeFormat === "24h");

  const statusTabs: { value: AppointmentStatus | "all"; label: string }[] = [
    { value: "scheduled", label: t("common.scheduled") },
    { value: "missed", label: t("common.needsReview") },
    { value: "completed", label: t("common.completed") },
    { value: "cancelled", label: t("common.cancelled") },
    { value: "all", label: t("common.all") },
  ];
  const initialTab =
    searchParams.get("tab") === "plans" ? "plans" : "appointments";
  const paramStatus = searchParams.get("status") as AppointmentStatus | "all" | null;
  const initialStatus =
    paramStatus && VALID_STATUSES.includes(paramStatus)
      ? paramStatus
      : "scheduled";

  const [activeTab, setActiveTab] = useState<"appointments" | "plans">(
    initialTab
  );
  const [statusFilter, setStatusFilter] = useState<AppointmentStatus | "all">(
    initialStatus
  );
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [createApptOpen, setCreateApptOpen] = useState(false);
  const [createApptDefaults, setCreateApptDefaults] = useState<{
    clientId?: string;
    sessionPlanId?: string;
  }>({});
  const [createPlanOpen, setCreatePlanOpen] = useState(false);
  const [confirmDeleteAppt, setConfirmDeleteAppt] =
    useState<AppointmentDetail | null>(null);
  const [confirmDeletePlan, setConfirmDeletePlan] =
    useState<SessionPlanSummary | null>(null);
  const [deletePlanLinkedAppts, setDeletePlanLinkedAppts] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 200);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const { data: onboarding } = useOnboardingStatus();
  const businessTimezone = onboarding?.business?.timezone ?? "UTC";

  const {
    data: appointments = [],
    isLoading: loadingAppts,
    isError: apptError,
    error: apptErrObj,
  } = useAppointmentsList({
    search: debouncedSearch || null,
    status: statusFilter === "all" ? null : statusFilter,
  });

  const { data: plans = [], isLoading: loadingPlans } = useSessionPlansList({});
  const { data: clientsData } = useClientsList({
    filter: "active",
    limit: 200,
    offset: 0,
  });
  const { data: servicesData } = useServicesList({ filter: "active" });

  const createAppointment = useCreateAppointment();
  const createSessionPlanWithAppointments =
    useCreateSessionPlanWithAppointments();
  const archiveSessionPlan = useArchiveSessionPlan();
  const deleteAppointment = useDeleteAppointment();
  const deleteSessionPlan = useDeleteSessionPlan();

  const activeClients = clientsData?.items ?? [];
  const activeServices = servicesData?.items ?? [];

  const handleArchivePlan = async (id: string) => {
    setActionError(null);
    try {
      await archiveSessionPlan.mutateAsync(id);
    } catch (err) {
      setActionError(extractErrorMessage(err));
    }
  };

  const handleConfirmDeleteAppt = async () => {
    if (!confirmDeleteAppt) return;
    setActionError(null);
    try {
      await deleteAppointment.mutateAsync(confirmDeleteAppt.id);
      setConfirmDeleteAppt(null);
    } catch (err) {
      setConfirmDeleteAppt(null);
      setActionError(extractErrorMessage(err));
    }
  };

  const handleConfirmDeletePlan = async () => {
    if (!confirmDeletePlan) return;
    setActionError(null);
    try {
      await deleteSessionPlan.mutateAsync({
        id: confirmDeletePlan.id,
        deleteLinkedAppointments:
          confirmDeletePlan.linked_total > 0 && deletePlanLinkedAppts,
      });
      setConfirmDeletePlan(null);
      setDeletePlanLinkedAppts(false);
    } catch (err) {
      setConfirmDeletePlan(null);
      setActionError(extractErrorMessage(err));
    }
  };

  return (
    <PageLayout
      maxWidth="5xl"
      header={
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              {t("appointments.title")}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {t("appointments.subtitle")}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => setCreatePlanOpen(true)}>
              <FolderKanban className="size-4" />
              {t("appointments.newSessionPlan")}
            </Button>
            <Button
              onClick={() => {
                setCreateApptDefaults({});
                setCreateApptOpen(true);
              }}
            >
              <Plus className="size-4" />
              {t("common.newAppointment")}
            </Button>
          </div>
        </div>
      }
    >

      <div className="flex items-center gap-2 border-b border-border">
        <button
          type="button"
          onClick={() => setActiveTab("appointments")}
          className={`inline-flex items-center gap-2 border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
            activeTab === "appointments"
              ? "border-primary text-foreground"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <CalendarClock className="size-4" />
          <span>{t("appointments.tabAppointments")}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("plans")}
          className={`inline-flex items-center gap-2 border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
            activeTab === "plans"
              ? "border-primary text-foreground"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <FolderKanban className="size-4" />
          <span>{t("appointments.tabPlans", { count: plans.length })}</span>
        </button>
      </div>

      {(apptError || actionError) && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive"
        >
          {actionError ?? extractErrorMessage(apptErrObj)}
        </div>
      )}

      {activeTab === "appointments" ? (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Appointment status filter"
              className="inline-flex flex-wrap items-center rounded-lg border border-border bg-card p-1 self-start"
            >
              {statusTabs.map((tab) => {
                const selected = statusFilter === tab.value;
                return (
                  <button
                    key={tab.value}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setStatusFilter(tab.value)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      selected
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="relative flex-1 md:max-w-sm">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={t("appointments.searchPlaceholder")}
                aria-label="Search appointments"
                className="pl-8"
              />
            </div>
          </div>

          {loadingAppts ? (
            <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
              {t("appointments.loadingAppointments")}
            </div>
          ) : appointments.length === 0 ? (
            <div className="rounded-xl border border-border bg-card p-10 text-center space-y-3">
              <div className="mx-auto size-10 rounded-full bg-secondary flex items-center justify-center text-muted-foreground">
                <CalendarClock className="size-5" />
              </div>
              <h2 className="text-base font-medium">
                {t("appointments.noAppointmentsFound")}
              </h2>
              <p className="text-sm text-muted-foreground max-w-sm mx-auto">
                {debouncedSearch
                  ? t("appointments.noMatchingAppointments", {
                      query: debouncedSearch,
                    })
                  : t("appointments.scheduleToStart")}
              </p>
              {!debouncedSearch && (
                <Button size="sm" onClick={() => setCreateApptOpen(true)}>
                  <Plus className="size-4" />
                  {t("common.scheduleAppointment")}
                </Button>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-border bg-card overflow-hidden">
              <ul className="divide-y divide-border">
                {appointments.map((appt) => (
                  <li
                    key={appt.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-5 py-4 hover:bg-accent/40 transition-colors"
                  >
                    <Link
                      to={`/appointments/${appt.id}`}
                      className="min-w-0 flex-1 space-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-sm">
                          {appt.client_name}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                            appt.status === "missed"
                              ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                              : "bg-secondary text-secondary-foreground"
                          }`}
                        >
                          {appt.status === "completed" ? (
                            <CheckCircle2 className="size-3 text-primary" />
                          ) : appt.status === "cancelled" ? (
                            <XCircle className="size-3 text-muted-foreground" />
                          ) : appt.status === "missed" ? (
                            <AlertTriangle className="size-3" />
                          ) : (
                            <Clock className="size-3" />
                          )}
                          {appt.status === "completed"
                            ? t("common.completed")
                            : appt.status === "cancelled"
                              ? t("common.cancelled")
                              : appt.status === "missed"
                                ? t("common.needsReview")
                                : t("common.scheduled")}
                        </span>
                        {appt.session_plan_title && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-secondary/70 px-2 py-0.5 text-[11px] text-muted-foreground">
                            <FolderKanban className="size-3" />
                            {appt.session_plan_title}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {formatFriendlyTimeRange(
                          appt.start_local,
                          appt.end_local,
                          { use24Hour, language }
                        )}{" "}
                        ·{" "}
                        {appt.services
                          .map((s) => s.service_name_snapshot)
                          .join(", ")}
                      </p>
                    </Link>

                    <div className="flex items-center gap-2 shrink-0">
                      <Link
                        to={`/appointments/${appt.id}`}
                        className="text-xs font-medium text-muted-foreground hover:text-foreground px-2 py-1 rounded-md hover:bg-accent/60 transition-colors"
                      >
                        {t("appointments.openArrow")}
                      </Link>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                        aria-label={`Delete appointment for ${appt.client_name}`}
                        onClick={() => {
                          setActionError(null);
                          setConfirmDeleteAppt(appt);
                        }}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {loadingPlans ? (
            <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
              {t("appointments.loadingPlans")}
            </div>
          ) : plans.length === 0 ? (
            <div className="rounded-xl border border-border bg-card p-10 text-center space-y-3">
              <div className="mx-auto size-10 rounded-full bg-secondary flex items-center justify-center text-muted-foreground">
                <FolderKanban className="size-5" />
              </div>
              <h2 className="text-base font-medium">
                {t("appointments.noPlansYet")}
              </h2>
              <p className="text-sm text-muted-foreground max-w-sm mx-auto">
                {t("appointments.noPlansHint")}
              </p>
              <Button size="sm" onClick={() => setCreatePlanOpen(true)}>
                <Plus className="size-4" />
                {t("appointments.createSessionPlan")}
              </Button>
            </div>
          ) : (
            <div className="rounded-xl border border-border bg-card overflow-hidden">
              <ul className="divide-y divide-border">
                {plans.map((plan) => (
                  <li
                    key={plan.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-sm">
                          {plan.title}
                        </span>
                        <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium capitalize text-secondary-foreground">
                          {plan.status === "archived"
                            ? t("common.archived")
                            : plan.status === "completed"
                              ? t("common.completed")
                              : t("common.active")}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {t("common.client")}:{" "}
                        <Link
                          to={`/clients/${plan.client_id}`}
                          className="underline hover:text-foreground"
                        >
                          {plan.client_name}
                        </Link>{" "}
                        ·{" "}
                        {t("appointments.planStats", {
                          planned: plan.planned_sessions,
                          linked: plan.linked_total,
                          completed: plan.linked_completed,
                          scheduled: plan.linked_scheduled,
                        })}
                      </p>
                      {plan.description && (
                        <p className="text-xs text-muted-foreground">
                          {plan.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {plan.status !== "archived" && (
                        <>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setCreateApptDefaults({
                                clientId: plan.client_id,
                                sessionPlanId: plan.id,
                              });
                              setCreateApptOpen(true);
                            }}
                          >
                            <Plus className="size-3.5" />
                            {t("appointments.addSession")}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={archiveSessionPlan.isPending}
                            onClick={() => handleArchivePlan(plan.id)}
                          >
                            <Archive className="size-3.5" />
                            {t("common.archive")}
                          </Button>
                        </>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:text-destructive hover:bg-destructive/10"
                        disabled={deleteSessionPlan.isPending}
                        onClick={() => {
                          setActionError(null);
                          setDeletePlanLinkedAppts(false);
                          setConfirmDeletePlan(plan);
                        }}
                      >
                        <Trash2 className="size-3.5" />
                        {t("common.delete")}
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {createApptOpen && (
        <AppointmentFormDialog
          open={createApptOpen}
          mode="create"
          defaultClientId={createApptDefaults.clientId}
          defaultSessionPlanId={createApptDefaults.sessionPlanId}
          clients={activeClients}
          services={activeServices}
          sessionPlans={plans}
          businessTimezone={businessTimezone}
          isSubmitting={createAppointment.isPending}
          onClose={() => {
            setCreateApptOpen(false);
            setCreateApptDefaults({});
          }}
          onCreate={async (input) => {
            await createAppointment.mutateAsync(input);
          }}
        />
      )}

      {createPlanOpen && (
        <SessionPlanFormDialog
          open={createPlanOpen}
          clients={activeClients}
          services={activeServices}
          businessTimezone={businessTimezone}
          isSubmitting={createSessionPlanWithAppointments.isPending}
          onClose={() => setCreatePlanOpen(false)}
          onSubmit={async (values) => {
            await createSessionPlanWithAppointments.mutateAsync(values);
          }}
        />
      )}

      {confirmDeleteAppt && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-list-appt-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 text-card-foreground shadow-lg space-y-4">
            <h2 id="delete-list-appt-title" className="text-lg font-semibold">
              {t("appointments.deleteApptTitle", {
                name: confirmDeleteAppt.client_name,
              })}
            </h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              {confirmDeleteAppt.session_plan_title
                ? t("appointments.deleteApptPlanWarning", {
                    plan: confirmDeleteAppt.session_plan_title,
                  })
                : t("appointments.deleteApptConfirmBody", {
                    date: formatFriendlyDateTime(
                      confirmDeleteAppt.start_local,
                      { use24Hour, language }
                    ),
                  })}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                onClick={() => setConfirmDeleteAppt(null)}
                disabled={deleteAppointment.isPending}
              >
                {t("common.cancel")}
              </Button>
              <Button
                variant="destructive"
                onClick={handleConfirmDeleteAppt}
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

      {confirmDeletePlan && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-plan-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 text-card-foreground shadow-lg space-y-4">
            <h2 id="delete-plan-title" className="text-lg font-semibold">
              {t("appointments.deletePlanTitle", {
                title: confirmDeletePlan.title,
              })}
            </h2>

            {confirmDeletePlan.linked_total > 0 ? (
              <div className="space-y-3 text-sm">
                <p className="text-muted-foreground leading-relaxed">
                  {t("appointments.deletePlanLinkedIntro", {
                    client: confirmDeletePlan.client_name,
                    count: confirmDeletePlan.linked_total,
                    word:
                      confirmDeletePlan.linked_total === 1
                        ? t("appointments.linkedApptSingular")
                        : t("appointments.linkedApptPlural"),
                  })}
                </p>

                <div className="space-y-2">
                  <label className="flex items-start gap-2.5 rounded-lg bg-secondary/60 p-3 cursor-pointer">
                    <input
                      type="radio"
                      name="delete-plan-mode"
                      checked={!deletePlanLinkedAppts}
                      onChange={() => setDeletePlanLinkedAppts(false)}
                      className="mt-0.5"
                    />
                    <span className="text-xs leading-relaxed">
                      <span className="block font-medium text-foreground">
                        {t("appointments.deletePlanOnlyTitle")}
                      </span>
                      <span className="text-muted-foreground">
                        {t("appointments.deletePlanOnlyHint", {
                          count: confirmDeletePlan.linked_total,
                        })}
                      </span>
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 rounded-lg bg-destructive/10 p-3 cursor-pointer">
                    <input
                      type="radio"
                      name="delete-plan-mode"
                      checked={deletePlanLinkedAppts}
                      onChange={() => setDeletePlanLinkedAppts(true)}
                      className="mt-0.5"
                    />
                    <span className="text-xs leading-relaxed">
                      <span className="block font-medium text-destructive">
                        {t("appointments.deletePlanAndApptsTitle", {
                          count: confirmDeletePlan.linked_total,
                          word:
                            confirmDeletePlan.linked_total === 1
                              ? t("dashboard.appointmentSingular")
                              : t("dashboard.appointmentPlural"),
                        })}
                      </span>
                      <span className="text-muted-foreground">
                        {t("appointments.deletePlanAndApptsHint")}
                      </span>
                    </span>
                  </label>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground leading-relaxed">
                {t("appointments.deletePlanNoLinked")}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                onClick={() => {
                  setConfirmDeletePlan(null);
                  setDeletePlanLinkedAppts(false);
                }}
                disabled={deleteSessionPlan.isPending}
              >
                {t("common.cancel")}
              </Button>
              <Button
                variant="destructive"
                onClick={handleConfirmDeletePlan}
                disabled={deleteSessionPlan.isPending}
              >
                {deleteSessionPlan.isPending
                  ? t("common.deleting")
                  : confirmDeletePlan.linked_total > 0 && deletePlanLinkedAppts
                    ? t("appointments.deletePlanAndApptsButton")
                    : t("appointments.deletePlanButton")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </PageLayout>
  );
}
