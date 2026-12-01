export type AppLanguage = "en" | "es";

export const LANGUAGE_OPTIONS: {
  value: AppLanguage;
  label: string;
  nativeLabel: string;
}[] = [
  { value: "en", label: "English", nativeLabel: "English" },
  { value: "es", label: "Spanish", nativeLabel: "Español" },
];
