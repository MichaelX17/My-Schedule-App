import { invokeCommand } from "@/services/tauri";

export type CsvEntity =
  | "clients"
  | "services"
  | "appointments"
  | "appointment_services";

export type BackupType = "manual" | "automatic" | "safety";
export type SelectiveBackupScope =
  | "clients"
  | "services"
  | "clients_and_services";

export interface ExportResult {
  format: string;
  filename: string;
  file_path: string;
  size_bytes: number;
  record_count: number;
  exported_at_utc: string;
}

export interface BackupMetadata {
  id: string;
  filename: string;
  backup_type: BackupType;
  app_version: string;
  schema_version: number;
  created_at_utc: string;
  size_bytes: number;
  integrity_status: string;
  notes: string | null;
}

export interface BackupValidationResult {
  valid: boolean;
  integrity_ok: boolean;
  schema_compatible: boolean;
  backup_schema_version: number;
  current_schema_version: number;
  message: string;
}

export interface RestoreResult {
  restored_filename: string;
  restored_schema_version: number;
  safety_backup: BackupMetadata;
}

export interface SelectiveBackupMetadata {
  filename: string;
  file_path: string;
  scope: SelectiveBackupScope;
  app_version: string;
  created_at_utc: string;
  size_bytes: number;
  clients_count: number;
  services_count: number;
  notes: string | null;
}

export interface SelectiveRestoreResult {
  restored_filename: string;
  scope: SelectiveBackupScope;
  clients_restored: number;
  services_restored: number;
  safety_backup: BackupMetadata;
}

export async function exportBusinessJson(
  customFilename?: string | null
): Promise<ExportResult> {
  return invokeCommand<ExportResult>("export_business_json", {
    customFilename: customFilename || null,
  });
}

export async function exportEntityCsv(
  entity: CsvEntity,
  customFilename?: string | null
): Promise<ExportResult> {
  return invokeCommand<ExportResult>("export_entity_csv", {
    entity,
    customFilename: customFilename || null,
  });
}

export async function listBackups(): Promise<BackupMetadata[]> {
  return invokeCommand<BackupMetadata[]>("list_backups");
}

export async function createManualBackup(
  notes?: string | null
): Promise<BackupMetadata> {
  return invokeCommand<BackupMetadata>("create_manual_backup", {
    notes: notes || null,
  });
}

export async function validateBackup(
  backupType: BackupType,
  filename: string
): Promise<BackupValidationResult> {
  return invokeCommand<BackupValidationResult>("validate_backup", {
    backupType,
    filename,
  });
}

export async function restoreBackup(
  backupType: BackupType,
  filename: string
): Promise<RestoreResult> {
  return invokeCommand<RestoreResult>("restore_backup", {
    backupType,
    filename,
  });
}

export async function createSelectiveBackup(
  scope: SelectiveBackupScope,
  notes?: string | null
): Promise<SelectiveBackupMetadata> {
  return invokeCommand<SelectiveBackupMetadata>("create_selective_backup", {
    scope,
    notes: notes || null,
  });
}

export async function listSelectiveBackups(): Promise<
  SelectiveBackupMetadata[]
> {
  return invokeCommand<SelectiveBackupMetadata[]>("list_selective_backups");
}

export async function restoreSelectiveBackup(
  filename: string
): Promise<SelectiveRestoreResult> {
  return invokeCommand<SelectiveRestoreResult>("restore_selective_backup", {
    filename,
  });
}
