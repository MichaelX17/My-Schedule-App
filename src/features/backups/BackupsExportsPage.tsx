import { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  DatabaseBackup,
  Download,
  FileJson,
  FileSpreadsheet,
  Layers,
  RotateCcw,
  ShieldCheck,
  Users,
} from "lucide-react";
import { PageLayout } from "@/components/layout/PageLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTranslation } from "@/i18n";
import { formatFriendlyUtcTimestamp } from "@/lib/dateTimeFormat";
import type {
  BackupMetadata,
  CsvEntity,
  ExportResult,
  SelectiveBackupMetadata,
  SelectiveBackupScope,
} from "@/services/backups";
import { extractErrorMessage } from "@/services/business";
import { useThemeStore } from "@/stores/theme.store";
import {
  useBackupsList,
  useCreateManualBackup,
  useCreateSelectiveBackup,
  useExportCsv,
  useExportJson,
  useRestoreBackup,
  useRestoreSelectiveBackup,
  useSelectiveBackupsList,
  useValidateBackup,
} from "./hooks/useBackups";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function BackupTypeBadge({ type }: { type: BackupMetadata["backup_type"] }) {
  const { t } = useTranslation();
  if (type === "automatic") {
    return (
      <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-secondary-foreground">
        {t("backups.badgeAutomatic")}
      </span>
    );
  }
  if (type === "safety") {
    return (
      <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-300">
        {t("backups.badgeSafety")}
      </span>
    );
  }
  return (
    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
      {t("backups.badgeManual")}
    </span>
  );
}

export function BackupsExportsPanel() {
  const { t, language } = useTranslation();
  const use24Hour = useThemeStore((s) => s.timeFormat === "24h");
  const [customExportName, setCustomExportName] = useState("");
  const [lastExport, setLastExport] = useState<ExportResult | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<BackupMetadata | null>(
    null
  );
  const [selectiveRestoreTarget, setSelectiveRestoreTarget] =
    useState<SelectiveBackupMetadata | null>(null);

  const simpleCsvEntities: { value: CsvEntity; label: string }[] = [
    { value: "clients", label: t("backups.clientsCsv") },
    { value: "services", label: t("backups.servicesCsv") },
    { value: "appointments", label: t("backups.appointmentsCsv") },
  ];

  const scopeLabel = (scope: SelectiveBackupScope): string => {
    switch (scope) {
      case "clients":
        return t("common.clients");
      case "services":
        return t("common.services");
      case "clients_and_services":
        return `${t("common.clients")} & ${t("common.services")}`;
    }
  };

  const {
    data: backups = [],
    isLoading,
    isError,
    error,
  } = useBackupsList();
  const { data: selectiveBackups = [], isLoading: loadingSelective } =
    useSelectiveBackupsList();

  const createManualBackup = useCreateManualBackup();
  const createSelectiveBackup = useCreateSelectiveBackup();
  const restoreSelectiveBackup = useRestoreSelectiveBackup();
  const validateBackup = useValidateBackup();
  const restoreBackup = useRestoreBackup();
  const exportJson = useExportJson();
  const exportCsv = useExportCsv();

  const latestBackup = backups[0] ?? null;

  const handleCreateSelectiveBackup = async (scope: SelectiveBackupScope) => {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const meta = await createSelectiveBackup.mutateAsync({
        scope,
        notes: `${scopeLabel(scope)}`,
      });
      setStatusMessage(
        t("backups.backupSavedMsg", { size: formatBytes(meta.size_bytes) })
      );
    } catch (err) {
      setErrorMessage(extractErrorMessage(err));
    }
  };

  const handleConfirmSelectiveRestore = async () => {
    if (!selectiveRestoreTarget) return;
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await restoreSelectiveBackup.mutateAsync(
        selectiveRestoreTarget.filename
      );
      setSelectiveRestoreTarget(null);
      setStatusMessage(
        t("backups.backupRestoredMsg", {
          filename: res.safety_backup.filename,
        })
      );
    } catch (err) {
      setSelectiveRestoreTarget(null);
      setErrorMessage(extractErrorMessage(err));
    }
  };

  const handleExportJson = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await exportJson.mutateAsync(customExportName.trim() || null);
      setLastExport(res);
      setCustomExportName("");
    } catch (err) {
      setErrorMessage(extractErrorMessage(err));
    }
  };

  const handleExportCsv = async (entity: CsvEntity) => {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await exportCsv.mutateAsync({
        entity,
        customFilename: customExportName.trim() || null,
      });
      setLastExport(res);
      setCustomExportName("");
    } catch (err) {
      setErrorMessage(extractErrorMessage(err));
    }
  };

  const handleCreateManualBackup = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const meta = await createManualBackup.mutateAsync("Manual backup");
      setStatusMessage(
        t("backups.backupSavedMsg", { size: formatBytes(meta.size_bytes) })
      );
    } catch (err) {
      setErrorMessage(extractErrorMessage(err));
    }
  };

  const handleValidateBackup = async (item: BackupMetadata) => {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const result = await validateBackup.mutateAsync({
        backupType: item.backup_type,
        filename: item.filename,
      });
      if (result.valid) {
        setStatusMessage(t("backups.backupVerifiedMsg"));
      } else {
        setErrorMessage(result.message);
      }
    } catch (err) {
      setErrorMessage(extractErrorMessage(err));
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreTarget) return;
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await restoreBackup.mutateAsync({
        backupType: restoreTarget.backup_type,
        filename: restoreTarget.filename,
      });
      setRestoreTarget(null);
      setStatusMessage(
        t("backups.backupRestoredMsg", {
          filename: res.safety_backup.filename,
        })
      );
    } catch (err) {
      setRestoreTarget(null);
      setErrorMessage(extractErrorMessage(err));
    }
  };

  const busyExport = exportJson.isPending || exportCsv.isPending;

  return (
    <div className="space-y-6">
      {statusMessage && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/8 p-3.5 text-sm text-foreground"
        >
          <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-card p-3.5 text-sm text-destructive"
        >
          <AlertCircle className="size-4 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Calm Hero Backup Card */}
      <section
        aria-label={t("backups.heroTitle")}
        className="rounded-xl border border-emerald-500/35 bg-emerald-500/6 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div className="flex items-start gap-3">
          <div className="size-10 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
            <ShieldCheck className="size-5" aria-hidden="true" />
          </div>
          <div className="space-y-0.5">
            <h2 className="text-base font-semibold text-foreground">
              {t("backups.heroTitle")}
            </h2>
            <p className="text-xs text-muted-foreground">
              {latestBackup
                ? t("backups.heroLastSaved", {
                    date: formatFriendlyUtcTimestamp(
                      latestBackup.created_at_utc,
                      use24Hour,
                      language
                    ),
                    count: backups.length,
                    word:
                      backups.length === 1
                        ? t("backups.backupSingular")
                        : t("backups.backupPlural"),
                  })
                : t("backups.heroEmpty")}
            </p>
          </div>
        </div>

        <Button
          type="button"
          disabled={createManualBackup.isPending}
          onClick={handleCreateManualBackup}
          className="shrink-0"
        >
          <DatabaseBackup className="size-4" />
          {createManualBackup.isPending
            ? t("backups.savingBackup")
            : t("backups.backUpNow")}
        </Button>
      </section>

      {/* Plain-English Spreadsheet Exports */}
      <section
        aria-label={t("backups.exportSpreadsheetTitle")}
        className="rounded-xl border border-border bg-card p-5 space-y-4"
      >
        <div className="space-y-1">
          <h2 className="text-base font-semibold">
            {t("backups.exportSpreadsheetTitle")}
          </h2>
          <p className="text-xs text-muted-foreground">
            {t("backups.exportSpreadsheetHint")}
          </p>
        </div>

        <div className="max-w-sm">
          <label
            htmlFor="export-filename"
            className="block text-xs font-medium text-muted-foreground mb-1"
          >
            {t("backups.fileNameOptional")}
          </label>
          <Input
            id="export-filename"
            value={customExportName}
            onChange={(e) => setCustomExportName(e.target.value)}
            placeholder={t("backups.fileNamePlaceholder")}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {simpleCsvEntities.map((ent) => (
            <Button
              key={ent.value}
              type="button"
              variant="outline"
              disabled={busyExport}
              onClick={() => void handleExportCsv(ent.value)}
            >
              <FileSpreadsheet className="size-4" />
              {ent.label}
            </Button>
          ))}
        </div>

        {lastExport && (
          <div
            role="status"
            className="rounded-lg border border-border bg-muted/40 p-3 text-xs space-y-1"
          >
            <div className="flex items-center gap-1.5 font-medium text-foreground">
              <Download className="size-3.5 text-primary" />
              <span>
                {t("backups.exportedRecords", {
                  count: lastExport.record_count,
                  size: formatBytes(lastExport.size_bytes),
                })}
              </span>
            </div>
            <p className="text-muted-foreground break-all">
              {t("backups.savedTo")}{" "}
              <code className="font-mono text-foreground">
                {lastExport.file_path}
              </code>
            </p>
          </div>
        )}
      </section>

      {/* Saved Backups & Restore List */}
      <section
        aria-label={t("backups.savedBackupsTitle")}
        className="rounded-xl border border-border bg-card overflow-hidden"
      >
        <div className="border-b border-border bg-muted/30 px-5 py-3.5">
          <h2 className="text-base font-semibold">
            {t("backups.savedBackupsTitle")}
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {t("backups.savedBackupsHint")}
          </p>
        </div>

        {isError ? (
          <div role="alert" className="p-4 text-sm text-destructive">
            {extractErrorMessage(error)}
          </div>
        ) : isLoading ? (
          <div className="p-8 text-center text-sm text-muted-foreground">
            {t("backups.loadingBackups")}
          </div>
        ) : backups.length === 0 ? (
          <div className="p-10 text-center text-sm text-muted-foreground">
            {t("backups.noBackupsYet")}
          </div>
        ) : (
          <div className="divide-y divide-border">
            {backups.map((item) => (
              <div
                key={`${item.backup_type}-${item.filename}`}
                className="flex flex-col md:flex-row md:items-center justify-between gap-3 px-5 py-3.5"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-foreground">
                      {formatFriendlyUtcTimestamp(
                        item.created_at_utc,
                        use24Hour,
                        language
                      )}
                    </span>
                    <BackupTypeBadge type={item.backup_type} />
                    <span className="text-xs text-muted-foreground">
                      {formatBytes(item.size_bytes)}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground truncate">
                    {item.notes ? `${item.notes} · ` : ""}
                    <span className="font-mono text-[11px]">
                      {item.filename}
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={validateBackup.isPending}
                    onClick={() => void handleValidateBackup(item)}
                  >
                    <ShieldCheck className="size-3.5" />
                    {t("backups.verify")}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={restoreBackup.isPending}
                    onClick={() => setRestoreTarget(item)}
                  >
                    <RotateCcw className="size-3.5" />
                    {t("common.restore")}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Collapsible Advanced Backup & Export Tools */}
      <section
        aria-label={t("backups.advancedTitle")}
        className="rounded-xl border border-border bg-card overflow-hidden"
      >
        <button
          type="button"
          aria-expanded={showAdvanced}
          onClick={() => setShowAdvanced((v) => !v)}
          className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left hover:bg-accent/40 transition-colors cursor-pointer"
        >
          <div>
            <h2 className="text-sm font-semibold">
              {t("backups.advancedTitle")}
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t("backups.advancedHint")}
            </p>
          </div>
          <ChevronDown
            className={`size-4 text-muted-foreground shrink-0 transition-transform ${
              showAdvanced ? "rotate-180" : ""
            }`}
          />
        </button>

        {showAdvanced && (
          <div className="border-t border-border p-5 space-y-6">
            {/* Full JSON & Join CSV */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {t("backups.completeExports")}
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busyExport}
                  onClick={handleExportJson}
                >
                  <FileJson className="size-4" />
                  {t("backups.exportFullJson")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busyExport}
                  onClick={() => void handleExportCsv("appointment_services")}
                >
                  <FileSpreadsheet className="size-4" />
                  {t("backups.appointmentServicesCsv")}
                </Button>
              </div>
            </div>

            {/* Selective Backups */}
            <div className="space-y-3 border-t border-border pt-5">
              <div className="space-y-0.5">
                <h3 className="text-sm font-semibold">
                  {t("backups.partialBackupsTitle")}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {t("backups.partialBackupsHint")}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={createSelectiveBackup.isPending}
                  onClick={() => void handleCreateSelectiveBackup("clients")}
                >
                  <Users className="size-3.5" />
                  {t("backups.backUpClients")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={createSelectiveBackup.isPending}
                  onClick={() => void handleCreateSelectiveBackup("services")}
                >
                  <Briefcase className="size-3.5" />
                  {t("backups.backUpServices")}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={createSelectiveBackup.isPending}
                  onClick={() =>
                    void handleCreateSelectiveBackup("clients_and_services")
                  }
                >
                  <Layers className="size-3.5" />
                  {t("backups.backUpBoth")}
                </Button>
              </div>

              {loadingSelective ? (
                <p className="text-xs text-muted-foreground">
                  {t("backups.loadingPartialBackups")}
                </p>
              ) : selectiveBackups.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  {t("backups.noPartialBackups")}
                </p>
              ) : (
                <div className="rounded-lg border border-border divide-y divide-border overflow-hidden">
                  {selectiveBackups.map((item) => (
                    <div
                      key={item.filename}
                      className="flex flex-col md:flex-row md:items-center justify-between gap-2 p-3"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-medium text-foreground">
                            {formatFriendlyUtcTimestamp(
                              item.created_at_utc,
                              use24Hour,
                              language
                            )}
                          </span>
                          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                            {scopeLabel(item.scope)}
                          </span>
                          <span className="text-[11px] text-muted-foreground">
                            {formatBytes(item.size_bytes)}
                          </span>
                        </div>
                        <p className="text-[11px] font-mono text-muted-foreground truncate">
                          {item.filename}
                        </p>
                      </div>

                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={restoreSelectiveBackup.isPending}
                        onClick={() => setSelectiveRestoreTarget(item)}
                      >
                        <RotateCcw className="size-3.5" />
                        {t("common.restore")}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Explicit Selective Restore Confirmation Dialog */}
      {selectiveRestoreTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="selective-restore-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="size-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <h2
                  id="selective-restore-dialog-title"
                  className="text-base font-semibold"
                >
                  {t("backups.restorePartialTitle", {
                    scope: scopeLabel(selectiveRestoreTarget.scope),
                  })}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {t("backups.restorePartialBody", {
                    items: scopeLabel(selectiveRestoreTarget.scope),
                    date: formatFriendlyUtcTimestamp(
                      selectiveRestoreTarget.created_at_utc,
                      use24Hour,
                      language
                    ),
                  })}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t("backups.restorePartialSafety")}
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={restoreSelectiveBackup.isPending}
                onClick={() => setSelectiveRestoreTarget(null)}
              >
                {t("common.cancel")}
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={restoreSelectiveBackup.isPending}
                onClick={handleConfirmSelectiveRestore}
              >
                {restoreSelectiveBackup.isPending
                  ? t("backups.restoring")
                  : t("backups.yesRestorePartial")}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Explicit Restore Confirmation Dialog */}
      {restoreTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="restore-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="size-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <h2
                  id="restore-dialog-title"
                  className="text-base font-semibold"
                >
                  {t("backups.restoreDialogTitle")}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {t("backups.restoreDialogBody", {
                    date: formatFriendlyUtcTimestamp(
                      restoreTarget.created_at_utc,
                      use24Hour,
                      language
                    ),
                  })}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t("backups.restoreDialogSafety")}
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={restoreBackup.isPending}
                onClick={() => setRestoreTarget(null)}
              >
                {t("common.cancel")}
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={restoreBackup.isPending}
                onClick={handleConfirmRestore}
              >
                {restoreBackup.isPending
                  ? t("backups.restoring")
                  : t("backups.yesRestoreBackup")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function BackupsExportsPage() {
  const { t } = useTranslation();
  return (
    <PageLayout
      maxWidth="5xl"
      header={
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {t("backups.title")}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("backups.subtitle")}
          </p>
        </div>
      }
    >
      <BackupsExportsPanel />
    </PageLayout>
  );
}
