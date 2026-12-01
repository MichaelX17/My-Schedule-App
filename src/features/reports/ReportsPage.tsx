import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Users,
  XCircle,
} from "lucide-react";
import { PageLayout } from "@/components/layout/PageLayout";
import { Button } from "@/components/ui/button";
import {
  addDays,
  addMonths,
  formatDayHeader,
} from "@/features/calendar/utils/calendarDate";
import { formatDuration } from "@/features/services/validation";
import { useTranslation } from "@/i18n";
import type { AppLanguage } from "@/i18n/types";
import { extractErrorMessage } from "@/services/business";
import type { ReportPeriodType } from "@/services/reports";
import { OperationalBreakdownChart } from "./components/OperationalBreakdownChart";
import { useOperationalReport } from "./hooks/useReports";

function formatReportRangeHeading(
  periodType: ReportPeriodType,
  startYmd: string,
  endYmd: string,
  language: AppLanguage
): string {
  const s = formatDayHeader(startYmd, language);
  const e = formatDayHeader(endYmd, language);
  if (periodType === "monthly") {
    return `${s.monthLong} ${s.year}`;
  }
  if (language === "es") {
    return `Semana del ${s.dayNum} ${s.monthShort} – ${e.dayNum} ${e.monthShort}, ${e.year}`;
  }
  return `Week of ${s.monthShort} ${s.dayNum} – ${e.monthShort} ${e.dayNum}, ${e.year}`;
}

export function ReportsPage() {
  const { t, language } = useTranslation();
  const [periodType, setPeriodType] = useState<ReportPeriodType>("weekly");
  const [anchorDate, setAnchorDate] = useState<string | null>(null);

  const { data, isLoading, isFetching, isError, error } = useOperationalReport({
    period_type: periodType,
    anchor_date: anchorDate,
  });

  const activeAnchor = data?.anchor_date ?? anchorDate ?? "";

  const handleStep = (direction: -1 | 1) => {
    if (!activeAnchor) return;
    if (periodType === "weekly") {
      setAnchorDate(addDays(activeAnchor, direction * 7));
    } else {
      setAnchorDate(addMonths(activeAnchor, direction));
    }
  };

  const handleCurrentPeriod = () => {
    setAnchorDate(null);
  };

  return (
    <PageLayout
      maxWidth="6xl"
      header={
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              {t("reports.title")}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {t("reports.subtitle")}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Report cadence"
              className="inline-flex rounded-md border border-border bg-background p-0.5"
            >
              <button
                type="button"
                aria-pressed={periodType === "weekly"}
                onClick={() => setPeriodType("weekly")}
                className={`rounded px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  periodType === "weekly"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t("reports.weekly")}
              </button>
              <button
                type="button"
                aria-pressed={periodType === "monthly"}
                onClick={() => setPeriodType("monthly")}
                className={`rounded px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  periodType === "monthly"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t("reports.monthly")}
              </button>
            </div>

            <div className="inline-flex items-center rounded-md border border-border bg-background p-0.5">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8"
                aria-label={t("calendar.previousPeriod")}
                onClick={() => handleStep(-1)}
              >
                <ChevronLeft className="size-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 px-2.5 text-xs"
                onClick={handleCurrentPeriod}
              >
                {t("reports.current")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8"
                aria-label={t("calendar.nextPeriod")}
                onClick={() => handleStep(1)}
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        </div>
      }
    >
      {isError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-card p-4 text-sm text-destructive"
        >
          <AlertCircle className="size-4 mt-0.5 shrink-0" />
          <div>
            <p className="font-medium">{t("reports.unableToLoad")}</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {extractErrorMessage(error)}
            </p>
          </div>
        </div>
      ) : isLoading && !data ? (
        <div className="rounded-xl border border-border bg-card py-16 text-center text-sm text-muted-foreground">
          {t("reports.loadingReport")}
        </div>
      ) : data ? (
        <div className={`space-y-6 ${isFetching ? "opacity-80" : ""}`}>
          <div className="rounded-xl border border-border bg-card px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="text-sm font-semibold" aria-live="polite">
              {formatReportRangeHeading(
                data.period_type,
                data.period_start_local,
                data.period_end_local,
                language
              )}
            </h2>
            <span className="text-xs text-muted-foreground">
              {data.period_type === "weekly"
                ? t("reports.weeklySummary")
                : t("reports.monthlySummary")}
            </span>
          </div>

          {/* Status & Operational KPI Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">
                {t("reports.kpiTotal")}
              </p>
              <p className="text-2xl font-semibold tabular-nums mt-1">
                {data.counts.total}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {t("reports.kpiAllStatuses")}
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card p-4">
              <div className="flex items-center gap-1 text-xs text-primary">
                <Clock className="size-3.5" aria-hidden="true" />
                <span>{t("common.scheduled")}</span>
              </div>
              <p className="text-2xl font-semibold tabular-nums mt-1">
                {data.counts.scheduled}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {t("reports.kpiScheduledHint")}
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card p-4">
              <div className="flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                <span>{t("common.completed")}</span>
              </div>
              <p className="text-2xl font-semibold tabular-nums mt-1">
                {data.counts.completed}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {data.completion_rate_percent !== null
                  ? t("reports.kpiCompletedPct", {
                      pct: data.completion_rate_percent,
                    })
                  : t("reports.kpiNoSessions")}
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card p-4">
              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                <XCircle className="size-3.5" aria-hidden="true" />
                <span>{t("common.cancelled")}</span>
              </div>
              <p className="text-2xl font-semibold tabular-nums mt-1">
                {data.counts.cancelled}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {t("reports.kpiCancelledHint")}
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">
                {t("reports.kpiBookedTime")}
              </p>
              <p className="text-2xl font-semibold tabular-nums mt-1">
                {data.total_active_minutes > 0
                  ? formatDuration(data.total_active_minutes)
                  : "0m"}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {t("reports.kpiBookedTimeHint")}
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card p-4">
              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                <Users className="size-3.5" aria-hidden="true" />
                <span>{t("reports.kpiClientsServed")}</span>
              </div>
              <p className="text-2xl font-semibold tabular-nums mt-1">
                {data.unique_clients_served}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {t("reports.kpiClientsServedHint")}
              </p>
            </div>
          </div>

          {/* Daily Chart + Accessible Table */}
          <OperationalBreakdownChart
            periodType={data.period_type}
            points={data.daily_breakdown}
          />

          {/* Top Services Table */}
          <section
            aria-label={t("reports.mostBookedServices")}
            className="rounded-xl border border-border bg-card overflow-hidden"
          >
            <div className="border-b border-border bg-muted/30 px-4 py-2.5 flex items-center justify-between">
              <h3 className="text-sm font-semibold">
                {t("reports.mostBookedServices")}
              </h3>
              <span className="text-xs text-muted-foreground">
                {t("reports.excludesCancelled")}
              </span>
            </div>

            {data.top_services.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                {t("reports.noServicesPeriod")}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b border-border bg-muted/20 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2 text-left font-medium">
                        {t("common.service")}
                      </th>
                      <th className="px-4 py-2 text-right font-medium">
                        {t("reports.colSessions")}
                      </th>
                      <th className="px-4 py-2 text-right font-medium">
                        {t("reports.colTotalDuration")}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {data.top_services.map((svc) => (
                      <tr key={svc.service_name}>
                        <td className="px-4 py-2 font-medium">
                          {svc.service_name}
                        </td>
                        <td className="px-4 py-2 text-right tabular-nums">
                          {svc.appointment_count}
                        </td>
                        <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">
                          {formatDuration(svc.total_minutes)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : null}
    </PageLayout>
  );
}
