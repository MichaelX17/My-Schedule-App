import { useEffect, useMemo, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  Bell,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  DatabaseBackup,
  Eye,
  EyeOff,
  Globe,
  HardDrive,
  ImagePlus,
  Monitor,
  Moon,
  Palette,
  Sun,
  Trash2,
  Wrench,
} from "lucide-react";
import { PageLayout } from "@/components/layout/PageLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { BackupsExportsPanel } from "@/features/backups/BackupsExportsPage";
import {
  useBusinessLogo,
  useOnboardingStatus,
  useRemoveBusinessLogo,
  useUpdateBusinessProfile,
  useUploadBusinessLogo,
} from "@/features/onboarding/hooks/useBusinessProfile";
import { LANGUAGE_OPTIONS, useTranslation } from "@/i18n";
import { formatFriendlyTimezone } from "@/lib/dateTimeFormat";
import { getAvailableTimezones } from "@/lib/timezones";
import { extractErrorMessage } from "@/services/business";
import type { AccentColor, ThemeMode } from "@/services/settings";
import {
  getAppInfo,
  getDatabaseHealth,
  getStorageInfo,
  isTauriRuntime,
} from "@/services/tauri";
import { useThemeStore, type TimeFormat } from "@/stores/theme.store";
import { UpdatesSection } from "./components/UpdatesSection";
import {
  useAppSettings,
  useAutostartEnabled,
  useSetAutostartEnabled,
  useUpdateAppSettings,
} from "./hooks/useAppSettings";

const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const ALLOWED_LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];

type SettingsTab =
  | "business"
  | "appearance"
  | "reminders"
  | "backups"
  | "advanced";

const VALID_TABS: SettingsTab[] = [
  "business",
  "appearance",
  "reminders",
  "backups",
  "advanced",
];

const profileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Business name is required.")
    .max(120, "Business name must be 120 characters or fewer."),
  address: z.string().max(255).optional(),
  city: z.string().max(255).optional(),
  region: z.string().max(255).optional(),
  postal_code: z.string().max(255).optional(),
  country: z.string().max(255).optional(),
  phone: z.string().max(255).optional(),
  email: z
    .string()
    .max(255)
    .optional()
    .refine(
      (val) => {
        if (!val || val.trim().length === 0) return true;
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim());
      },
      { message: "Please enter a valid email address or leave it blank." }
    ),
  website: z.string().max(255).optional(),
  timezone: z.string().trim().min(1, "Business timezone is required."),
});

type ProfileFormValues = z.infer<typeof profileSchema>;

function parseSettingsTab(raw: string | null): SettingsTab {
  if (raw && VALID_TABS.includes(raw as SettingsTab)) {
    return raw as SettingsTab;
  }
  return "business";
}

export function SettingsPage() {
  const { t, language, setLanguage } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = parseSettingsTab(searchParams.get("tab"));

  const settingsTabs: {
    id: SettingsTab;
    label: string;
    icon: typeof Building2;
  }[] = [
    { id: "business", label: t("settings.tabBusiness"), icon: Building2 },
    { id: "appearance", label: t("settings.tabAppearance"), icon: Palette },
    { id: "reminders", label: t("settings.tabReminders"), icon: Bell },
    { id: "backups", label: t("settings.tabBackups"), icon: DatabaseBackup },
    { id: "advanced", label: t("settings.tabAdvanced"), icon: Wrench },
  ];

  const themeOptions: { value: ThemeMode; label: string; icon: typeof Sun }[] =
    [
      { value: "light", label: t("settings.themeLight"), icon: Sun },
      { value: "dark", label: t("settings.themeDark"), icon: Moon },
      { value: "system", label: t("settings.themeSystem"), icon: Monitor },
    ];

  const accentOptions: {
    value: AccentColor;
    label: string;
    swatchClass: string;
  }[] = [
    {
      value: "slate",
      label: t("settings.accentSlate"),
      swatchClass: "bg-slate-700 dark:bg-slate-200",
    },
    {
      value: "blue",
      label: t("settings.accentBlue"),
      swatchClass: "bg-blue-600 dark:bg-blue-400",
    },
    {
      value: "emerald",
      label: t("settings.accentEmerald"),
      swatchClass: "bg-emerald-600 dark:bg-emerald-400",
    },
    {
      value: "violet",
      label: t("settings.accentViolet"),
      swatchClass: "bg-violet-600 dark:bg-violet-400",
    },
    {
      value: "amber",
      label: t("settings.accentAmber"),
      swatchClass: "bg-amber-600 dark:bg-amber-400",
    },
    {
      value: "rose",
      label: t("settings.accentRose"),
      swatchClass: "bg-rose-600 dark:bg-rose-400",
    },
  ];

  const timeFormatOptions: {
    value: TimeFormat;
    label: string;
    example: string;
  }[] = [
    { value: "12h", label: t("settings.clock12h"), example: "2:30 PM" },
    { value: "24h", label: t("settings.clock24h"), example: "14:30" },
  ];

  const setActiveTab = (tab: SettingsTab) => {
    const next = new URLSearchParams(searchParams);
    next.set("tab", tab);
    setSearchParams(next, { replace: true });
    setSaveMessage(null);
    setErrorMessage(null);
  };

  const { timeFormat, setTimeFormat } = useThemeStore();
  const { data: status } = useOnboardingStatus();
  const business = status?.business ?? null;

  const { data: logo } = useBusinessLogo(Boolean(business?.logo_filename));
  const { data: appSettings } = useAppSettings();
  const { data: autostartEnabled = false, isLoading: loadingAutostart } =
    useAutostartEnabled();
  const setAutostart = useSetAutostartEnabled();
  const { data: appInfo } = useQuery({
    queryKey: ["system", "app-info"],
    queryFn: getAppInfo,
    enabled: isTauriRuntime(),
    staleTime: Infinity,
  });
  const { data: storageInfo } = useQuery({
    queryKey: ["system", "storage-info"],
    queryFn: getStorageInfo,
    enabled: isTauriRuntime(),
    staleTime: 60_000,
  });
  const { data: dbHealth } = useQuery({
    queryKey: ["system", "db-health"],
    queryFn: getDatabaseHealth,
    enabled: isTauriRuntime(),
    staleTime: 60_000,
  });

  const updateProfile = useUpdateBusinessProfile();
  const uploadLogo = useUploadBusinessLogo();
  const removeLogo = useRemoveBusinessLogo();
  const updateSettings = useUpdateAppSettings();

  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingTimezoneSubmit, setPendingTimezoneSubmit] =
    useState<ProfileFormValues | null>(null);
  const [revealStoragePath, setRevealStoragePath] = useState(false);
  const [retentionDraft, setRetentionDraft] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const retentionInput =
    retentionDraft ?? String(appSettings?.auto_backup_retention ?? 30);

  const timezoneOptions = useMemo(
    () =>
      getAvailableTimezones(business?.timezone).map((tz) => ({
        value: tz,
        label: formatFriendlyTimezone(tz),
      })),
    [business?.timezone]
  );

  const {
    control,
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isDirty },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      name: business?.name ?? "",
      address: business?.address ?? "",
      city: business?.city ?? "",
      region: business?.region ?? "",
      postal_code: business?.postal_code ?? "",
      country: business?.country ?? "",
      phone: business?.phone ?? "",
      email: business?.email ?? "",
      website: business?.website ?? "",
      timezone: business?.timezone ?? "UTC",
    },
  });

  const watchedTimezone = useWatch({ control, name: "timezone" });

  useEffect(() => {
    if (business) {
      reset({
        name: business.name,
        address: business.address ?? "",
        city: business.city ?? "",
        region: business.region ?? "",
        postal_code: business.postal_code ?? "",
        country: business.country ?? "",
        phone: business.phone ?? "",
        email: business.email ?? "",
        website: business.website ?? "",
        timezone: business.timezone,
      });
    }
  }, [business, reset]);

  const commitProfileUpdate = async (values: ProfileFormValues) => {
    setSaveMessage(null);
    setErrorMessage(null);
    try {
      await updateProfile.mutateAsync({
        name: values.name,
        address: values.address || null,
        city: values.city || null,
        region: values.region || null,
        postal_code: values.postal_code || null,
        country: values.country || null,
        phone: values.phone || null,
        email: values.email || null,
        website: values.website || null,
        timezone: values.timezone,
      });
      setSaveMessage(t("settings.businessSavedMsg"));
    } catch (err) {
      setErrorMessage(extractErrorMessage(err));
    }
  };

  const onSubmitProfile = async (values: ProfileFormValues) => {
    if (business && values.timezone !== business.timezone) {
      setPendingTimezoneSubmit(values);
      return;
    }
    await commitProfileUpdate(values);
  };

  const handleLogoFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    setSaveMessage(null);
    setErrorMessage(null);
    const file = event.target.files?.[0];
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    const isAllowedExt =
      lowerName.endsWith(".png") ||
      lowerName.endsWith(".jpg") ||
      lowerName.endsWith(".jpeg") ||
      lowerName.endsWith(".webp");
    if (!ALLOWED_LOGO_TYPES.includes(file.type) && !isAllowedExt) {
      setErrorMessage(t("onboarding.logoTypeError"));
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      setErrorMessage(t("onboarding.logoSizeError"));
      return;
    }

    try {
      const buffer = await file.arrayBuffer();
      await uploadLogo.mutateAsync(Array.from(new Uint8Array(buffer)));
      setSaveMessage(t("settings.logoUpdatedMsg"));
    } catch (err) {
      setErrorMessage(extractErrorMessage(err));
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRemoveLogo = async () => {
    setSaveMessage(null);
    setErrorMessage(null);
    try {
      await removeLogo.mutateAsync();
      setSaveMessage(t("settings.logoRemovedMsg"));
    } catch (err) {
      setErrorMessage(extractErrorMessage(err));
    }
  };

  const handlePrefChange = async (
    patch: Parameters<typeof updateSettings.mutateAsync>[0],
    feedback?: string
  ) => {
    setSaveMessage(null);
    setErrorMessage(null);
    try {
      await updateSettings.mutateAsync(patch);
      if (feedback) setSaveMessage(feedback);
    } catch (err) {
      setErrorMessage(extractErrorMessage(err));
    }
  };

  const handleAutostartChange = async (enabled: boolean) => {
    setSaveMessage(null);
    setErrorMessage(null);
    try {
      const saved = await setAutostart.mutateAsync(enabled);
      setSaveMessage(
        saved ? t("settings.autostartOnMsg") : t("settings.autostartOffMsg")
      );
    } catch (err) {
      setErrorMessage(extractErrorMessage(err));
    }
  };

  const handleSaveRetention = async () => {
    const parsed = Number(retentionInput);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 365) {
      setErrorMessage(t("settings.retentionLabel"));
      return;
    }
    await handlePrefChange(
      { auto_backup_retention: parsed },
      t("settings.retentionSavedMsg", { count: parsed })
    );
    setRetentionDraft(null);
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setSaveMessage(t("common.copiedToClipboard", { label }));
    } catch {
      setErrorMessage(
        t("common.copyFailed", { label: label.toLowerCase() })
      );
    }
  };

  const buildSanitizedDiagnostics = () => {
    return [
      `App: ${appInfo?.name ?? "My Schedule App"} v${appInfo?.version ?? "0.1.0"}`,
      `Storage Mode: ${storageInfo?.mode ?? "unknown"}`,
      `Fallback Reason: ${storageInfo?.fallback_reason ?? "none"}`,
      `Business Timezone: ${business?.timezone ?? "unknown"}`,
      `DB Integrity: ${dbHealth?.integrity_ok ? "ok" : "unknown"}`,
      `DB Journal Mode: ${dbHealth?.journal_mode ?? "unknown"}`,
      `DB Foreign Keys: ${dbHealth?.foreign_keys_enabled ? "on" : "unknown"}`,
      `DB Migrations Applied: ${dbHealth?.applied_migrations ?? 0} (latest v${dbHealth?.latest_migration_version ?? 0})`,
    ].join("\n");
  };

  return (
    <PageLayout
      maxWidth="4xl"
      header={
        <div className="space-y-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              {t("settings.title")}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {t("settings.subtitle")}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Settings sections"
            className="flex items-center gap-1 overflow-x-auto pb-0.5"
          >
            {settingsTabs.map((tab) => {
              const Icon = tab.icon;
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-2 shrink-0 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    selected
                      ? "bg-primary text-primary-foreground shadow-2xs"
                      : "text-muted-foreground hover:bg-accent/70 hover:text-foreground"
                  }`}
                >
                  <Icon className="size-3.5" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      }
    >
      {saveMessage && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/8 px-4 py-3 text-sm text-foreground"
        >
          <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{saveMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/40 bg-card px-4 py-3 text-sm text-destructive"
        >
          {errorMessage}
        </div>
      )}

      {/* TAB 1: BUSINESS */}
      {activeTab === "business" && (
        <section
          aria-label={t("settings.businessProfileTitle")}
          className="rounded-xl border border-border bg-card p-6 space-y-6"
        >
          <div>
            <h2 className="text-base font-semibold">
              {t("settings.businessProfileTitle")}
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t("settings.businessProfileHint")}
            </p>
          </div>

          {/* Logo Controls */}
          <div className="flex flex-wrap items-center gap-4 pb-5 border-b border-border">
            {logo ? (
              <img
                src={logo.data_url}
                alt={t("onboarding.businessLogo")}
                className="size-14 rounded-lg border border-border object-cover"
              />
            ) : (
              <div className="size-14 rounded-lg border border-dashed border-border bg-muted/40 flex items-center justify-center text-xs text-muted-foreground">
                {t("settings.noLogo")}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogoFileChange}
                  className="hidden"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={uploadLogo.isPending}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <ImagePlus className="size-4" />
                  {logo ? t("settings.changeLogo") : t("settings.uploadLogo")}
                </Button>
                {logo && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={removeLogo.isPending}
                    onClick={handleRemoveLogo}
                  >
                    <Trash2 className="size-4" />
                    {t("common.remove")}
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                {t("settings.logoHint")}
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit(onSubmitProfile)} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="settings-business-name">
                  {t("onboarding.businessName")} *
                </Label>
                <Input
                  id="settings-business-name"
                  {...register("name")}
                  aria-invalid={Boolean(errors.name)}
                />
                {errors.name && (
                  <p className="text-xs text-destructive">
                    {errors.name.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="settings-timezone">
                  {t("settings.businessTimezone")} *
                </Label>
                <Select
                  id="settings-timezone"
                  aria-label={t("settings.businessTimezone")}
                  aria-invalid={Boolean(errors.timezone)}
                  value={watchedTimezone}
                  options={timezoneOptions}
                  onChange={(nextTz) =>
                    setValue("timezone", nextTz, {
                      shouldDirty: true,
                      shouldValidate: true,
                    })
                  }
                  searchable
                  searchPlaceholder={t("onboarding.timezoneSearchPlaceholder")}
                />
                {errors.timezone && (
                  <p className="text-xs text-destructive">
                    {errors.timezone.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="settings-phone">{t("onboarding.phone")}</Label>
                <Input id="settings-phone" {...register("phone")} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="settings-email">{t("onboarding.email")}</Label>
                <Input id="settings-email" type="email" {...register("email")} />
                {errors.email && (
                  <p className="text-xs text-destructive">
                    {errors.email.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="settings-address">
                  {t("onboarding.streetAddress")}
                </Label>
                <Input id="settings-address" {...register("address")} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="settings-city">{t("onboarding.city")}</Label>
                <Input id="settings-city" {...register("city")} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="settings-region">
                  {t("onboarding.region")}
                </Label>
                <Input id="settings-region" {...register("region")} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="settings-postal">
                  {t("onboarding.postalCode")}
                </Label>
                <Input id="settings-postal" {...register("postal_code")} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="settings-country">
                  {t("onboarding.country")}
                </Label>
                <Input id="settings-country" {...register("country")} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="settings-website">
                  {t("onboarding.website")}
                </Label>
                <Input id="settings-website" {...register("website")} />
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <Button
                type="submit"
                disabled={!isDirty || updateProfile.isPending}
              >
                {updateProfile.isPending
                  ? t("common.saving")
                  : t("settings.saveBusinessDetails")}
              </Button>
            </div>
          </form>
        </section>
      )}

      {/* TAB 2: APPEARANCE */}
      {activeTab === "appearance" && (
        <section
          aria-label="Appearance settings"
          className="rounded-xl border border-border bg-card p-6 space-y-6"
        >
          {/* Language */}
          <div className="space-y-2.5">
            <div>
              <Label>{t("settings.languageLabel")}</Label>
              <p className="text-xs text-muted-foreground mt-0.5">
                {t("settings.languageHint")}
              </p>
            </div>
            <div
              role="group"
              aria-label={t("settings.languageLabel")}
              className="grid grid-cols-2 gap-2.5 max-w-sm"
            >
              {LANGUAGE_OPTIONS.map((opt) => {
                const active = language === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setLanguage(opt.value);
                      setSaveMessage(t("settings.languageChangedMsg"));
                    }}
                    className={`flex items-center justify-center gap-2 rounded-lg border px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-foreground hover:bg-accent"
                    }`}
                  >
                    <Globe className="size-4" aria-hidden="true" />
                    <span>{opt.nativeLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5 border-t border-border pt-5">
            <div>
              <Label>{t("settings.themeLabel")}</Label>
              <p className="text-xs text-muted-foreground mt-0.5">
                {t("settings.themeHint")}
              </p>
            </div>
            <div
              role="group"
              aria-label="Theme mode"
              className="grid grid-cols-3 gap-2.5 max-w-md"
            >
              {themeOptions.map((opt) => {
                const Icon = opt.icon;
                const active =
                  (appSettings?.theme_mode ?? "system") === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      void handlePrefChange(
                        { theme_mode: opt.value },
                        t("settings.themeChangedMsg", { label: opt.label })
                      )
                    }
                    className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-foreground hover:bg-accent"
                    }`}
                  >
                    <Icon className="size-4" aria-hidden="true" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5 border-t border-border pt-5">
            <div>
              <Label>{t("settings.accentLabel")}</Label>
              <p className="text-xs text-muted-foreground mt-0.5">
                {t("settings.accentHint")}
              </p>
            </div>
            <div
              role="group"
              aria-label="Accent color"
              className="flex flex-wrap gap-2"
            >
              {accentOptions.map((opt) => {
                const active =
                  (appSettings?.accent_color ?? "slate") === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      void handlePrefChange(
                        { accent_color: opt.value },
                        t("settings.accentChangedMsg", { label: opt.label })
                      )
                    }
                    className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      active
                        ? "border-primary bg-accent text-accent-foreground ring-1 ring-primary"
                        : "border-border bg-background text-foreground hover:bg-accent/50"
                    }`}
                  >
                    <span
                      className={`size-3 rounded-full ${opt.swatchClass}`}
                      aria-hidden="true"
                    />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5 border-t border-border pt-5">
            <div>
              <Label>{t("settings.clockFormatLabel")}</Label>
              <p className="text-xs text-muted-foreground mt-0.5">
                {t("settings.clockFormatHint")}
              </p>
            </div>
            <div
              role="group"
              aria-label="Clock format"
              className="grid grid-cols-2 gap-2.5 max-w-sm"
            >
              {timeFormatOptions.map((opt) => {
                const active = timeFormat === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setTimeFormat(opt.value);
                      setSaveMessage(
                        t("settings.clockChangedMsg", { label: opt.label })
                      );
                    }}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-foreground hover:bg-accent"
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="size-3.5" aria-hidden="true" />
                      {opt.label}
                    </span>
                    <span
                      className={`text-xs ${
                        active
                          ? "text-primary-foreground/80"
                          : "text-muted-foreground"
                      }`}
                    >
                      {opt.example}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* TAB 3: REMINDERS */}
      {activeTab === "reminders" && (
        <div className="space-y-6">
          <section
            aria-label={t("settings.startWithComputerTitle")}
            className="rounded-xl border border-border bg-card p-6 space-y-3"
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold">
                  {t("settings.startWithComputerTitle")}
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                  {t("settings.startWithComputerHint")}
                </p>
              </div>
              <Switch
                aria-label={t("settings.startWithComputerTitle")}
                disabled={loadingAutostart || setAutostart.isPending}
                checked={autostartEnabled}
                onCheckedChange={(checked) =>
                  void handleAutostartChange(checked)
                }
              />
            </div>
          </section>

          <section
            aria-label={t("settings.appointmentRemindersTitle")}
            className="rounded-xl border border-border bg-card p-6 space-y-5"
          >
            <div>
              <h2 className="text-base font-semibold">
                {t("settings.appointmentRemindersTitle")}
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                {t("settings.appointmentRemindersHint")}
              </p>
            </div>

            <div className="divide-y divide-border">
              <div className="flex items-center justify-between gap-4 py-3 first:pt-0">
                <div>
                  <p className="text-sm font-medium">
                    {t("settings.turnOnReminders")}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t("settings.turnOnRemindersHint")}
                  </p>
                </div>
                <Switch
                  aria-label={t("settings.turnOnReminders")}
                  checked={appSettings?.reminders_enabled ?? true}
                  onCheckedChange={(checked) =>
                    void handlePrefChange({ reminders_enabled: checked })
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-4 py-3">
                <div>
                  <p className="text-sm font-medium">
                    {t("settings.oneDayBefore")}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t("settings.oneDayBeforeHint")}
                  </p>
                </div>
                <Switch
                  aria-label={t("settings.oneDayBefore")}
                  disabled={!(appSettings?.reminders_enabled ?? true)}
                  checked={appSettings?.reminder_one_day_before ?? true}
                  onCheckedChange={(checked) =>
                    void handlePrefChange({ reminder_one_day_before: checked })
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-4 py-3">
                <div>
                  <p className="text-sm font-medium">
                    {t("settings.oneHourBefore")}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t("settings.oneHourBeforeHint")}
                  </p>
                </div>
                <Switch
                  aria-label={t("settings.oneHourBefore")}
                  disabled={!(appSettings?.reminders_enabled ?? true)}
                  checked={appSettings?.reminder_one_hour_before ?? true}
                  onCheckedChange={(checked) =>
                    void handlePrefChange({ reminder_one_hour_before: checked })
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-4 py-3">
                <div>
                  <p className="text-sm font-medium">
                    {t("settings.morningSummary")}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t("settings.morningSummaryHint")}
                  </p>
                </div>
                <Switch
                  aria-label={t("settings.morningSummary")}
                  disabled={!(appSettings?.reminders_enabled ?? true)}
                  checked={appSettings?.reminder_day_of_launch ?? true}
                  onCheckedChange={(checked) =>
                    void handlePrefChange({ reminder_day_of_launch: checked })
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-4 py-3 last:pb-0">
                <div>
                  <p className="text-sm font-medium">
                    {t("settings.desktopAlerts")}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t("settings.desktopAlertsHint")}
                  </p>
                </div>
                <Switch
                  aria-label={t("settings.desktopAlerts")}
                  disabled={!(appSettings?.reminders_enabled ?? true)}
                  checked={appSettings?.os_notifications_enabled ?? true}
                  onCheckedChange={(checked) =>
                    void handlePrefChange({ os_notifications_enabled: checked })
                  }
                />
              </div>
            </div>

            <p className="text-xs text-muted-foreground rounded-lg border border-border bg-muted/35 p-3.5 leading-relaxed">
              {t("settings.remindersClosedNote")}
            </p>
          </section>
        </div>
      )}

      {/* TAB 4: BACKUPS & DATA */}
      {activeTab === "backups" && (
        <div className="space-y-6">
          <section
            aria-label={t("settings.autoBackupsTitle")}
            className="rounded-xl border border-border bg-card p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold">
                  {t("settings.autoBackupsTitle")}
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {t("settings.autoBackupsHint")}
                </p>
              </div>
              <Switch
                aria-label={t("settings.autoBackupsTitle")}
                checked={appSettings?.auto_backup_enabled ?? true}
                onCheckedChange={(checked) =>
                  void handlePrefChange({ auto_backup_enabled: checked })
                }
              />
            </div>

            <div className="flex flex-wrap items-end gap-2 pt-2 border-t border-border">
              <div className="space-y-1">
                <Label htmlFor="auto-backup-retention">
                  {t("settings.retentionLabel")}
                </Label>
                <Input
                  id="auto-backup-retention"
                  type="number"
                  min={1}
                  max={365}
                  value={retentionInput}
                  onChange={(e) => setRetentionDraft(e.target.value)}
                  className="w-36"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                disabled={updateSettings.isPending}
                onClick={handleSaveRetention}
              >
                {t("common.save")}
              </Button>
            </div>
          </section>

          <BackupsExportsPanel />
        </div>
      )}

      {/* TAB 5: ADVANCED */}
      {activeTab === "advanced" && (
        <div className="space-y-6">
          <UpdatesSection />

          {/* Data Storage Location */}
          <section
            aria-label={t("settings.dataFolderTitle")}
            className="rounded-xl border border-border bg-card p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <HardDrive
                  className="size-4 text-primary"
                  aria-hidden="true"
                />
                <h2 className="text-base font-semibold">
                  {t("settings.dataFolderTitle")}
                </h2>
              </div>

              {storageInfo && (
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setRevealStoragePath((v) => !v)}
                  >
                    {revealStoragePath ? (
                      <>
                        <EyeOff className="size-3.5" />
                        {t("settings.hidePath")}
                      </>
                    ) : (
                      <>
                        <Eye className="size-3.5" />
                        {t("settings.revealPath")}
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      void handleCopyText(
                        storageInfo.data_dir,
                        t("settings.dataFolderTitle")
                      )
                    }
                  >
                    <Copy className="size-3.5" />
                    {t("common.copy")}
                  </Button>
                </div>
              )}
            </div>

            <p className="text-xs text-muted-foreground">
              {t("settings.storageModeLabel")}{" "}
              <span className="font-medium text-foreground">
                {storageInfo?.mode === "portable"
                  ? t("settings.storagePortable")
                  : storageInfo?.mode === "fallback"
                    ? t("settings.storageFallback")
                    : t("settings.checking")}
              </span>
            </p>

            {storageInfo?.fallback_reason && (
              <p className="text-xs text-muted-foreground">
                {storageInfo.fallback_reason}
              </p>
            )}

            {revealStoragePath && storageInfo && (
              <p className="font-mono text-xs text-foreground break-all bg-muted/40 rounded-lg p-2.5 border border-border">
                {storageInfo.data_dir}
              </p>
            )}
          </section>

          {/* About & Support Info */}
          <section
            aria-label={t("settings.aboutTitle")}
            className="rounded-xl border border-border bg-card p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <img
                  src="/app-logo.png"
                  alt="My Schedule App"
                  className="size-8 rounded-lg object-cover shrink-0"
                />
                <div>
                  <h2 className="text-base font-semibold">
                    {t("settings.aboutTitle")}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {t("settings.aboutSubtitle", {
                      version: appInfo?.version ?? "0.1.0",
                    })}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  void handleCopyText(
                    buildSanitizedDiagnostics(),
                    t("settings.copySupportInfo")
                  )
                }
              >
                <Copy className="size-3.5" />
                {t("settings.copySupportInfo")}
              </Button>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs">
              <div className="flex justify-between border-b border-border py-1.5">
                <dt className="text-muted-foreground">
                  {t("settings.dbHealthLabel")}
                </dt>
                <dd className="font-medium">
                  {dbHealth?.integrity_ok
                    ? t("settings.dbHealthy")
                    : t("settings.checking")}
                </dd>
              </div>
              <div className="flex justify-between border-b border-border py-1.5">
                <dt className="text-muted-foreground">
                  {t("settings.timezoneLabel")}
                </dt>
                <dd className="font-medium">
                  {business?.timezone
                    ? formatFriendlyTimezone(business.timezone)
                    : "..."}
                </dd>
              </div>
            </dl>
          </section>
        </div>
      )}

      {/* Timezone Change Confirmation Dialog */}
      {pendingTimezoneSubmit && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="tz-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="size-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <h2 id="tz-confirm-title" className="text-base font-semibold">
                  {t("settings.tzConfirmTitle")}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {t("settings.tzConfirmBody", {
                    from: formatFriendlyTimezone(business?.timezone ?? ""),
                    to: formatFriendlyTimezone(pendingTimezoneSubmit.timezone),
                  })}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t("settings.tzConfirmHint")}
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPendingTimezoneSubmit(null)}
              >
                {t("common.cancel")}
              </Button>
              <Button
                type="button"
                disabled={updateProfile.isPending}
                onClick={async () => {
                  const vals = pendingTimezoneSubmit;
                  setPendingTimezoneSubmit(null);
                  await commitProfileUpdate(vals);
                }}
              >
                {t("settings.tzConfirmButton")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </PageLayout>
  );
}
