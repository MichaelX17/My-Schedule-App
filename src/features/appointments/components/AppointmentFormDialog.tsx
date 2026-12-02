import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, Clock, UserPlus, X } from "lucide-react";
import { ClientCombobox } from "@/components/shared/ClientCombobox";
import { DateTimeLocalPicker } from "@/components/shared/DateTimeLocalPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { formatDuration } from "@/features/services/validation";
import { useTranslation } from "@/i18n";
import {
  formatFriendlyTime,
  formatFriendlyTimeRange,
} from "@/lib/dateTimeFormat";
import {
  checkAppointmentOverlaps,
  type AppointmentDetail,
  type CreateAppointmentInput,
  type DstDisambiguation,
  type OverlapWarning,
  type SessionPlanSummary,
  type UpdateAppointmentInput,
} from "@/services/appointments";
import { extractErrorMessage } from "@/services/business";
import type { Client } from "@/services/clients";
import type { Service } from "@/services/serviceCatalog";
import { isTauriRuntime } from "@/services/tauri";
import { useThemeStore } from "@/stores/theme.store";

const DURATION_PRESETS = [
  { minutes: 30, labelKey: "common.min30" },
  { minutes: 45, labelKey: "common.min45" },
  { minutes: 60, labelKey: "common.hr1" },
  { minutes: 90, labelKey: "common.hr1_5" },
  { minutes: 120, labelKey: "common.hr2" },
] as const;

function defaultLocalSlot(): { start: string; end: string } {
  const now = new Date();
  now.setMinutes(0, 0, 0);
  now.setHours(now.getHours() + 1);
  const end = new Date(now.getTime() + 60 * 60 * 1000);
  const fmt = (d: Date) => {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  return { start: fmt(now), end: fmt(end) };
}

function parseLocalToDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const [, y, mo, d, h, mi] = match;
  return new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi));
}

function addMinutesToLocal(startLocal: string, minutes: number): string {
  const dt = parseLocalToDate(startLocal);
  if (!dt) return startLocal;
  const next = new Date(dt.getTime() + minutes * 60_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}T${pad(next.getHours())}:${pad(next.getMinutes())}`;
}

function diffLocalMinutes(startLocal: string, endLocal: string): number {
  const s = parseLocalToDate(startLocal);
  const e = parseLocalToDate(endLocal);
  if (!s || !e) return 60;
  return Math.round((e.getTime() - s.getTime()) / 60_000);
}

interface AppointmentFormDialogProps {
  open: boolean;
  mode: "create" | "edit";
  initialAppointment?: AppointmentDetail | null;
  defaultClientId?: string;
  defaultSessionPlanId?: string;
  clients: Client[];
  services: Service[];
  sessionPlans: SessionPlanSummary[];
  businessTimezone: string;
  isSubmitting?: boolean;
  onClose: () => void;
  onCreate?: (input: CreateAppointmentInput) => Promise<void>;
  onUpdate?: (input: UpdateAppointmentInput) => Promise<void>;
}

export function AppointmentFormDialog({
  open,
  mode,
  initialAppointment,
  defaultClientId,
  defaultSessionPlanId,
  clients,
  services,
  sessionPlans,
  isSubmitting = false,
  onClose,
  onCreate,
  onUpdate,
}: AppointmentFormDialogProps) {
  const { t, language } = useTranslation();
  const timeFormat = useThemeStore((s) => s.timeFormat);
  const use24Hour = timeFormat === "24h";

  const defaults = useMemo(() => defaultLocalSlot(), []);
  const [clientMode, setClientMode] = useState<"existing" | "inline">("existing");
  const [clientId, setClientId] = useState(
    initialAppointment?.client_id ?? defaultClientId ?? clients[0]?.id ?? ""
  );
  const [inlineName, setInlineName] = useState("");
  const [inlinePhone, setInlinePhone] = useState("");
  const [inlineEmail, setInlineEmail] = useState("");
  const [sessionPlanId, setSessionPlanId] = useState(
    initialAppointment?.session_plan_id ?? defaultSessionPlanId ?? ""
  );
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>(
    initialAppointment?.services.map((s) => s.service_id) ?? []
  );
  const [startLocal, setStartLocal] = useState(
    initialAppointment?.start_local ?? defaults.start
  );
  const [endLocal, setEndLocal] = useState(
    initialAppointment?.end_local ?? defaults.end
  );
  const [showCustomEnd, setShowCustomEnd] = useState(false);
  const [dstChoice, setDstChoice] = useState<DstDisambiguation | "">("");
  const [notes, setNotes] = useState(initialAppointment?.notes ?? "");
  const [overlaps, setOverlaps] = useState<OverlapWarning[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const effectiveClientId =
    mode === "edit"
      ? initialAppointment?.client_id ?? ""
      : clientId || clients[0]?.id || "";

  const clientPlans = useMemo(
    () =>
      sessionPlans.filter(
        (p) => p.client_id === effectiveClientId && p.status !== "archived"
      ),
    [sessionPlans, effectiveClientId]
  );

  const currentDurationMinutes = useMemo(
    () => diffLocalMinutes(startLocal, endLocal),
    [startLocal, endLocal]
  );

  // Live non-blocking overlap check
  useEffect(() => {
    if (!open || !isTauriRuntime() || !startLocal || !endLocal) return;
    if (endLocal <= startLocal) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const result = await checkAppointmentOverlaps({
          start_local: startLocal,
          end_local: endLocal,
          dst_disambiguation: dstChoice || null,
          exclude_appointment_id:
            mode === "edit" ? initialAppointment?.id ?? null : null,
        });
        if (!cancelled) {
          setOverlaps(result);
        }
      } catch {
        if (!cancelled) {
          setOverlaps([]);
        }
      }
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, startLocal, endLocal, dstChoice, mode, initialAppointment?.id]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, isSubmitting, onClose]);

  if (!open) return null;

  const toggleService = (id: string) => {
    setSelectedServiceIds((prev) => {
      const next = prev.includes(id)
        ? prev.filter((item) => item !== id)
        : [...prev, id];
      if (next.length > 0 && startLocal) {
        const totalMins = next.reduce((sum, svcId) => {
          const svc = services.find((s) => s.id === svcId);
          return sum + (svc?.default_duration_minutes ?? 0);
        }, 0);
        if (totalMins >= 5) {
          setEndLocal(addMinutesToLocal(startLocal, totalMins));
        }
      }
      return next;
    });
  };

  const handleStartChange = (nextStart: string) => {
    setStartLocal(nextStart);
    if (!nextStart) return;
    const serviceMins = selectedServiceIds.reduce((sum, svcId) => {
      const svc = services.find((s) => s.id === svcId);
      return sum + (svc?.default_duration_minutes ?? 0);
    }, 0);
    const keepMins =
      serviceMins >= 5
        ? serviceMins
        : currentDurationMinutes >= 5
          ? currentDurationMinutes
          : 60;
    setEndLocal(addMinutesToLocal(nextStart, keepMins));
  };

  const handleSelectDurationPreset = (minutes: number) => {
    setShowCustomEnd(false);
    if (startLocal) {
      setEndLocal(addMinutesToLocal(startLocal, minutes));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (selectedServiceIds.length === 0) {
      setSubmitError(t("appointments.errSelectService"));
      return;
    }
    if (!startLocal || !endLocal) {
      setSubmitError(t("appointments.errDateRequired"));
      return;
    }
    if (endLocal <= startLocal) {
      setSubmitError(t("appointments.errEndAfterStart"));
      return;
    }

    try {
      if (mode === "create" && onCreate) {
        if (clientMode === "inline") {
          if (!inlineName.trim()) {
            setSubmitError(t("appointments.errClientNameRequired"));
            return;
          }
          await onCreate({
            client_id: null,
            inline_client: {
              full_name: inlineName.trim(),
              phone: inlinePhone.trim() || null,
              email: inlineEmail.trim() || null,
              address: null,
              notes: null,
            },
            session_plan_id: null,
            start_local: startLocal,
            end_local: endLocal,
            dst_disambiguation: dstChoice || null,
            service_ids: selectedServiceIds,
            notes: notes.trim() || null,
          });
        } else {
          if (!effectiveClientId) {
            setSubmitError(t("appointments.errSelectClient"));
            return;
          }
          await onCreate({
            client_id: effectiveClientId,
            inline_client: null,
            session_plan_id: sessionPlanId || null,
            start_local: startLocal,
            end_local: endLocal,
            dst_disambiguation: dstChoice || null,
            service_ids: selectedServiceIds,
            notes: notes.trim() || null,
          });
        }
      } else if (mode === "edit" && onUpdate && initialAppointment) {
        await onUpdate({
          id: initialAppointment.id,
          session_plan_id: sessionPlanId || null,
          start_local: startLocal,
          end_local: endLocal,
          dst_disambiguation: dstChoice || null,
          service_ids: selectedServiceIds,
          notes: notes.trim() || null,
        });
      }
      onClose();
    } catch (err) {
      setSubmitError(extractErrorMessage(err));
    }
  };

  const showDstDisambiguation =
    dstChoice !== "" ||
    (submitError?.toLowerCase().includes("occurs twice") ?? false);

  const endTimeLabel = endLocal
    ? formatFriendlyTime(endLocal.slice(11, 16), use24Hour)
    : "";

  const isPresetDuration = DURATION_PRESETS.some(
    (p) => p.minutes === currentDurationMinutes
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="appointment-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
    >
      <div className="w-full max-w-2xl rounded-xl border border-border bg-card text-card-foreground shadow-xl overflow-hidden my-auto">
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <h2 id="appointment-dialog-title" className="text-lg font-semibold">
            {mode === "create"
              ? t("appointments.newAppointmentTitle")
              : t("appointments.editAppointmentTitle")}
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label={t("common.closeDialog")}
          >
            <X className="size-4" />
          </Button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="p-6 space-y-5 max-h-[82vh] overflow-y-auto"
        >
          {/* 1. Client */}
          {mode === "create" ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="appt-client">
                  {t("common.client")}{" "}
                  <span className="text-destructive">*</span>
                </Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs text-primary hover:text-primary"
                  onClick={() => {
                    setClientMode((prev) =>
                      prev === "existing" ? "inline" : "existing"
                    );
                    setSessionPlanId("");
                  }}
                >
                  <UserPlus className="size-3.5" />
                  {clientMode === "existing"
                    ? t("appointments.newClientBtn")
                    : t("appointments.chooseExistingClient")}
                </Button>
              </div>

              {clientMode === "existing" ? (
                <ClientCombobox
                  id="appt-client"
                  clients={clients}
                  value={effectiveClientId}
                  onChange={(nextId) => {
                    setClientId(nextId);
                    setSessionPlanId("");
                  }}
                  onCreateNew={(prefill) => {
                    setInlineName(prefill);
                    setClientMode("inline");
                    setSessionPlanId("");
                  }}
                />
              ) : (
                <div className="rounded-lg border border-border bg-muted/35 p-4 space-y-3">
                  <p className="text-xs text-muted-foreground">
                    {t("appointments.newClientHint")}
                  </p>
                  <div className="space-y-1.5">
                    <Label htmlFor="inline-client-name">
                      {t("appointments.fullName")}{" "}
                      <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="inline-client-name"
                      placeholder={t("appointments.fullNamePlaceholder")}
                      value={inlineName}
                      onChange={(e) => setInlineName(e.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="inline-client-phone">
                        {t("onboarding.phone")}
                      </Label>
                      <Input
                        id="inline-client-phone"
                        placeholder={t("appointments.phonePlaceholder")}
                        value={inlinePhone}
                        onChange={(e) => setInlinePhone(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="inline-client-email">
                        {t("onboarding.email")}
                      </Label>
                      <Input
                        id="inline-client-email"
                        type="email"
                        placeholder={t("appointments.emailPlaceholder")}
                        value={inlineEmail}
                        onChange={(e) => setInlineEmail(e.target.value)}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-lg border border-border bg-muted/30 px-3.5 py-2.5 text-sm">
              <span className="text-muted-foreground">
                {t("common.client")}:
              </span>{" "}
              <span className="font-semibold">
                {initialAppointment?.client_name}
              </span>
            </div>
          )}

          {/* 2. Services */}
          <div className="space-y-2">
            <Label>
              {t("common.service")} <span className="text-destructive">*</span>
            </Label>
            {services.length === 0 ? (
              <p className="text-xs text-muted-foreground rounded-lg border border-dashed border-border p-3">
                {t("appointments.noServicesYet")}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {services.map((svc) => {
                  const checked = selectedServiceIds.includes(svc.id);
                  return (
                    <label
                      key={svc.id}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-sm cursor-pointer transition-colors ${
                        checked
                          ? "border-primary bg-primary/8 text-foreground shadow-2xs"
                          : "border-border bg-card hover:bg-accent/50"
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleService(svc.id)}
                          className="sr-only"
                        />
                        <span
                          aria-hidden="true"
                          className={`size-4 rounded flex items-center justify-center border shrink-0 transition-colors ${
                            checked
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-input bg-background"
                          }`}
                        >
                          {checked && <Check className="size-3" />}
                        </span>
                        <span className="truncate font-medium">{svc.name}</span>
                      </span>
                      <span className="text-xs text-muted-foreground shrink-0">
                        {formatDuration(svc.default_duration_minutes)}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. Date, Start Time & Duration */}
          <div className="space-y-3 rounded-xl border border-border bg-muted/25 p-4">
            <DateTimeLocalPicker
              id="appt-start"
              label={t("appointments.dateAndStartTime")}
              value={startLocal}
              onChange={handleStartChange}
              required
            />

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label>{t("common.duration")}</Label>
                {endTimeLabel && currentDurationMinutes > 0 && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                    <Clock className="size-3" aria-hidden="true" />
                    {t("appointments.endsAt")}{" "}
                    <span className="text-foreground">{endTimeLabel}</span>
                    {` (${formatDuration(currentDurationMinutes)})`}
                  </span>
                )}
              </div>

              <div
                role="group"
                aria-label={t("common.duration")}
                className="flex flex-wrap items-center gap-1.5"
              >
                {DURATION_PRESETS.map((preset) => {
                  const active =
                    !showCustomEnd &&
                    currentDurationMinutes === preset.minutes;
                  return (
                    <button
                      key={preset.minutes}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSelectDurationPreset(preset.minutes)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-foreground hover:bg-accent"
                      }`}
                    >
                      {t(preset.labelKey)}
                    </button>
                  );
                })}
                <button
                  type="button"
                  aria-pressed={showCustomEnd || !isPresetDuration}
                  onClick={() => setShowCustomEnd((prev) => !prev)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    showCustomEnd || !isPresetDuration
                      ? "border-primary bg-accent text-accent-foreground"
                      : "border-border bg-card text-muted-foreground hover:text-foreground hover:bg-accent"
                  }`}
                >
                  {showCustomEnd
                    ? t("appointments.hideCustomEnd")
                    : t("appointments.customEndTime")}
                </button>
              </div>
            </div>

            {showCustomEnd && (
              <div className="pt-2 border-t border-border">
                <DateTimeLocalPicker
                  id="appt-end"
                  label={t("appointments.endDateAndTime")}
                  value={endLocal}
                  onChange={setEndLocal}
                  required
                />
              </div>
            )}
          </div>

          {showDstDisambiguation && (
            <div className="space-y-1.5 rounded-lg border border-amber-500/40 bg-amber-500/8 p-3">
              <Label htmlFor="dst-choice">{t("appointments.dstTitle")}</Label>
              <p className="text-xs text-muted-foreground">
                {t("appointments.dstHint")}
              </p>
              <Select
                id="dst-choice"
                aria-label={t("appointments.dstTitle")}
                value={dstChoice}
                options={[
                  {
                    value: "" as DstDisambiguation | "",
                    label: t("appointments.dstChoose"),
                  },
                  {
                    value: "earlier" as DstDisambiguation | "",
                    label: t("appointments.dstEarlier"),
                  },
                  {
                    value: "later" as DstDisambiguation | "",
                    label: t("appointments.dstLater"),
                  },
                ]}
                onChange={(next) => setDstChoice(next)}
              />
            </div>
          )}

          {overlaps.length > 0 && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-foreground"
            >
              <AlertTriangle className="size-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-medium">
                  {t("appointments.overlapHeading", {
                    count: overlaps.length,
                    word:
                      overlaps.length === 1
                        ? t("dashboard.appointmentSingular")
                        : t("dashboard.appointmentPlural"),
                  })}
                </p>
                <ul className="list-disc pl-4 space-y-0.5 text-muted-foreground">
                  {overlaps.map((o) => (
                    <li key={o.appointment_id}>
                      {o.client_name} (
                      {formatFriendlyTimeRange(o.start_local, o.end_local, {
                        use24Hour,
                        language,
                      })}
                      )
                    </li>
                  ))}
                </ul>
                <p className="text-muted-foreground">
                  {t("appointments.overlapFooter")}
                </p>
              </div>
            </div>
          )}

          {/* Session plan selector shown only when relevant for the selected client */}
          {clientMode === "existing" && clientPlans.length > 0 && (
            <div className="space-y-1.5">
              <Label htmlFor="appt-plan">
                {t("appointments.sessionPlanLabel")}{" "}
                <span className="text-xs font-normal text-muted-foreground">
                  {t("common.optional")}
                </span>
              </Label>
              <Select
                id="appt-plan"
                aria-label={t("appointments.sessionPlanLabel")}
                value={sessionPlanId}
                options={[
                  {
                    value: "",
                    label: t("appointments.singleAppointmentOption"),
                  },
                  ...clientPlans.map((plan) => ({
                    value: plan.id,
                    label: t("appointments.planProgressOption", {
                      title: plan.title,
                      completed: plan.linked_completed,
                      planned: plan.planned_sessions,
                    }),
                  })),
                ]}
                onChange={(next) => setSessionPlanId(next)}
              />
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="appt-notes">
              {t("common.notes")}{" "}
              <span className="text-xs font-normal text-muted-foreground">
                {t("common.optional")}
              </span>
            </Label>
            <textarea
              id="appt-notes"
              rows={2}
              placeholder={t("appointments.notesPlaceholder")}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="flex w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground shadow-2xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          {submitError && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {submitError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isSubmitting}
            >
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting
                ? t("common.saving")
                : mode === "create"
                  ? t("common.scheduleAppointment")
                  : t("common.saveChanges")}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
