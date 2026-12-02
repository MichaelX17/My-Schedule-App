import { useMemo, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Building2,
  Check,
  Clock,
  Globe,
  ImagePlus,
  MapPin,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { LANGUAGE_OPTIONS, useTranslation } from "@/i18n";
import { formatFriendlyTimezone } from "@/lib/dateTimeFormat";
import {
  detectBrowserTimezone,
  getAvailableTimezones,
} from "@/lib/timezones";
import { extractErrorMessage } from "@/services/business";
import { useCreateBusinessProfile } from "./hooks/useBusinessProfile";

const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const ALLOWED_LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];

function resolveLogoMimeType(file: File): string | null {
  if (ALLOWED_LOGO_TYPES.includes(file.type)) {
    return file.type;
  }
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith(".png")) return "image/png";
  if (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")) {
    return "image/jpeg";
  }
  if (lowerName.endsWith(".webp")) return "image/webp";
  return null;
}

function bytesToDataUrl(bytes: Uint8Array, mimeType: string): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return `data:${mimeType};base64,${btoa(binary)}`;
}

const onboardingSchema = z.object({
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
        const trimmed = val.trim();
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
      },
      { message: "Please enter a valid email address or leave it blank." }
    ),
  website: z.string().max(255).optional(),
  timezone: z.string().trim().min(1, "Business timezone is required."),
});

type OnboardingFormValues = z.infer<typeof onboardingSchema>;

interface OnboardingWizardProps {
  detectedTimezone: string;
}

export function OnboardingWizard({ detectedTimezone }: OnboardingWizardProps) {
  const { t, language, setLanguage } = useTranslation();
  const defaultTz = detectedTimezone || detectBrowserTimezone();
  const [step, setStep] = useState(0);
  const [logoBytes, setLogoBytes] = useState<number[] | null>(null);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const createProfile = useCreateBusinessProfile();

  const steps = [
    { id: 0, title: t("onboarding.stepIdentity"), icon: Building2 },
    { id: 1, title: t("onboarding.stepContact"), icon: MapPin },
    { id: 2, title: t("onboarding.stepTimezone"), icon: Clock },
  ] as const;

  const {
    control,
    register,
    handleSubmit,
    trigger,
    setValue,
    formState: { errors },
  } = useForm<OnboardingFormValues>({
    resolver: zodResolver(onboardingSchema),
    defaultValues: {
      name: "",
      address: "",
      city: "",
      region: "",
      postal_code: "",
      country: "",
      phone: "",
      email: "",
      website: "",
      timezone: defaultTz,
    },
  });

  const [watchedName, watchedTimezone] = useWatch({
    control,
    name: ["name", "timezone"],
  });

  const timezoneOptions = useMemo(
    () =>
      getAvailableTimezones(defaultTz).map((tz) => ({
        value: tz,
        label: formatFriendlyTimezone(tz),
      })),
    [defaultTz]
  );

  const handleLogoFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    setLogoError(null);
    const file = event.target.files?.[0];
    if (!file) return;

    const mimeType = resolveLogoMimeType(file);
    if (!mimeType) {
      setLogoError(t("onboarding.logoTypeError"));
      event.target.value = "";
      return;
    }

    if (file.size === 0 || file.size > MAX_LOGO_BYTES) {
      setLogoError(t("onboarding.logoSizeError"));
      event.target.value = "";
      return;
    }

    const buffer = await file.arrayBuffer();
    const uint8 = new Uint8Array(buffer);
    setLogoBytes(Array.from(uint8));
    // Use an inline data: URL (allowed by CSP on both Windows WebView2 and Linux WebKitGTK)
    setLogoPreviewUrl(bytesToDataUrl(uint8, mimeType));
  };

  const handleClearLogo = () => {
    setLogoPreviewUrl(null);
    setLogoBytes(null);
    setLogoError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleNextStep = async () => {
    setSubmitError(null);
    if (step === 0) {
      const valid = await trigger("name");
      if (!valid) return;
      setStep(1);
    } else if (step === 1) {
      const valid = await trigger([
        "address",
        "city",
        "region",
        "postal_code",
        "country",
        "phone",
        "email",
        "website",
      ]);
      if (!valid) return;
      setStep(2);
    }
  };

  const handleSkipContactStep = () => {
    setSubmitError(null);
    setValue("address", "");
    setValue("city", "");
    setValue("region", "");
    setValue("postal_code", "");
    setValue("country", "");
    setValue("phone", "");
    setValue("email", "");
    setValue("website", "");
    setStep(2);
  };

  const onSubmit = async (values: OnboardingFormValues) => {
    setSubmitError(null);
    try {
      await createProfile.mutateAsync({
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
        logo_bytes: logoBytes,
      });
    } catch (err) {
      setSubmitError(extractErrorMessage(err));
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-2xl rounded-xl border border-border bg-card text-card-foreground shadow-sm overflow-hidden">
        <div className="border-b border-border px-6 py-5 sm:px-8">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <img
                src="/app-logo.png"
                alt="My Schedule App"
                className="size-11 rounded-xl object-cover shadow-xs shrink-0"
              />
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  {t("onboarding.firstRunSetup")}
                </p>
                <h1 className="mt-0.5 text-2xl font-semibold tracking-tight">
                  {t("onboarding.welcomeTitle")}
                </h1>
              </div>
            </div>

            <div
              role="group"
              aria-label={t("onboarding.languageLabel")}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-0.5 shrink-0"
            >
              <Globe
                className="size-3.5 text-muted-foreground ml-2 mr-0.5"
                aria-hidden="true"
              />
              {LANGUAGE_OPTIONS.map((opt) => {
                const active = language === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setLanguage(opt.value)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? "bg-primary text-primary-foreground shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {opt.nativeLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <p className="mt-2.5 text-sm text-muted-foreground">
            {t("onboarding.welcomeSubtitle")}
          </p>

          <nav aria-label="Setup steps" className="mt-5 flex items-center gap-2">
            {steps.map((s, idx) => {
              const Icon = s.icon;
              const isActive = idx === step;
              const isDone = idx < step;
              return (
                <div
                  key={s.id}
                  className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    isActive
                      ? "bg-primary text-primary-foreground"
                      : isDone
                        ? "bg-secondary text-secondary-foreground"
                        : "text-muted-foreground"
                  }`}
                >
                  {isDone ? (
                    <Check className="size-3.5" />
                  ) : (
                    <Icon className="size-3.5" />
                  )}
                  <span className="hidden sm:inline">{s.title}</span>
                </div>
              );
            })}
          </nav>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="p-6 sm:p-8 space-y-6">
          {step === 0 && (
            <div className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="business-name">
                  {t("onboarding.businessName")}{" "}
                  <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="business-name"
                  placeholder={t("onboarding.businessNamePlaceholder")}
                  autoFocus
                  aria-invalid={Boolean(errors.name)}
                  {...register("name")}
                />
                {errors.name && (
                  <p className="text-xs text-destructive" role="alert">
                    {errors.name.message}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="business-logo">
                  {t("onboarding.businessLogo")}{" "}
                  <span className="text-xs font-normal text-muted-foreground">
                    {t("common.optional")}
                  </span>
                </Label>
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 rounded-lg border border-dashed border-border p-4 bg-muted/30">
                  {logoPreviewUrl ? (
                    <img
                      src={logoPreviewUrl}
                      alt="Selected business logo preview"
                      className="size-16 rounded-lg object-cover border border-border bg-background"
                    />
                  ) : (
                    <div className="size-16 rounded-lg border border-border bg-background flex items-center justify-center text-muted-foreground">
                      <ImagePlus className="size-6" />
                    </div>
                  )}

                  <div className="flex-1 space-y-2">
                    <p className="text-xs text-muted-foreground">
                      {t("onboarding.logoHint")}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={fileInputRef}
                        id="business-logo"
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleLogoFileChange}
                        className="sr-only"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        {logoPreviewUrl
                          ? t("onboarding.changeLogo")
                          : t("onboarding.chooseImage")}
                      </Button>
                      {logoPreviewUrl && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={handleClearLogo}
                        >
                          <Trash2 className="size-3.5" />
                          {t("common.remove")}
                        </Button>
                      )}
                    </div>
                    {logoError && (
                      <p className="text-xs text-destructive" role="alert">
                        {logoError}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-medium">
                    {t("onboarding.contactHeading")}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {t("onboarding.contactSubheading")}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleSkipContactStep}
                >
                  {t("onboarding.skipForNow")}
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2 space-y-1.5">
                  <Label htmlFor="address">{t("onboarding.streetAddress")}</Label>
                  <Input
                    id="address"
                    placeholder={t("onboarding.streetAddressPlaceholder")}
                    {...register("address")}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="city">{t("onboarding.city")}</Label>
                  <Input id="city" placeholder="Madrid" {...register("city")} />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="region">{t("onboarding.region")}</Label>
                  <Input id="region" {...register("region")} />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="postal_code">
                    {t("onboarding.postalCode")}
                  </Label>
                  <Input id="postal_code" {...register("postal_code")} />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="country">{t("onboarding.country")}</Label>
                  <Input id="country" {...register("country")} />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="phone">{t("onboarding.phone")}</Label>
                  <Input
                    id="phone"
                    placeholder="+34 600 000 000"
                    {...register("phone")}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="email">{t("onboarding.email")}</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="contact@example.com"
                    aria-invalid={Boolean(errors.email)}
                    {...register("email")}
                  />
                  {errors.email && (
                    <p className="text-xs text-destructive" role="alert">
                      {errors.email.message}
                    </p>
                  )}
                </div>

                <div className="sm:col-span-2 space-y-1.5">
                  <Label htmlFor="website">{t("onboarding.website")}</Label>
                  <Input
                    id="website"
                    placeholder="https://example.com"
                    {...register("website")}
                  />
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="timezone">
                  {t("onboarding.timezoneLabel")}{" "}
                  <span className="text-destructive">*</span>
                </Label>
                <p className="text-xs text-muted-foreground">
                  {t("onboarding.timezoneDetected")}{" "}
                  <span className="font-medium text-foreground">
                    {formatFriendlyTimezone(defaultTz)}
                  </span>
                  . {t("onboarding.timezoneHelp")}
                </p>

                <Select
                  id="timezone"
                  aria-label={t("onboarding.timezoneLabel")}
                  aria-invalid={Boolean(errors.timezone)}
                  value={watchedTimezone}
                  options={timezoneOptions}
                  onChange={(nextTz) =>
                    setValue("timezone", nextTz, { shouldValidate: true })
                  }
                  searchable
                  searchPlaceholder={t("onboarding.timezoneSearchPlaceholder")}
                />
                {errors.timezone && (
                  <p className="text-xs text-destructive" role="alert">
                    {errors.timezone.message}
                  </p>
                )}
              </div>

              <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-1.5 text-sm">
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  {t("onboarding.summaryTitle")}
                </p>
                <p>
                  <span className="text-muted-foreground">
                    {t("onboarding.summaryBusiness")}
                  </span>{" "}
                  <span className="font-medium">
                    {watchedName?.trim() || "—"}
                  </span>
                </p>
                <p>
                  <span className="text-muted-foreground">
                    {t("onboarding.summaryLanguage")}
                  </span>{" "}
                  <span className="font-medium">
                    {LANGUAGE_OPTIONS.find((l) => l.value === language)
                      ?.nativeLabel ?? "English"}
                  </span>
                </p>
                <p>
                  <span className="text-muted-foreground">
                    {t("onboarding.summaryTimezone")}
                  </span>{" "}
                  <span className="font-medium text-xs">
                    {formatFriendlyTimezone(watchedTimezone)}
                  </span>
                </p>
                <p>
                  <span className="text-muted-foreground">
                    {t("onboarding.summaryLogo")}
                  </span>{" "}
                  <span>
                    {logoBytes
                      ? t("onboarding.included")
                      : t("onboarding.skipped")}
                  </span>
                </p>
              </div>
            </div>
          )}

          {submitError && (
            <div
              role="alert"
              className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {submitError}
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-border">
            <div>
              {step > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setStep((prev) => prev - 1)}
                  disabled={createProfile.isPending}
                >
                  {t("common.back")}
                </Button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {step < steps.length - 1 ? (
                <Button type="button" onClick={handleNextStep}>
                  {t("common.continue")}
                </Button>
              ) : (
                <Button type="submit" disabled={createProfile.isPending}>
                  {createProfile.isPending
                    ? t("common.saving")
                    : t("onboarding.completeSetup")}
                </Button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
