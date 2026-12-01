import { create } from "zustand";
import { en, type TranslationDictionary } from "./translations/en";
import { es } from "./translations/es";
import type { AppLanguage } from "./types";

export { LANGUAGE_OPTIONS, type AppLanguage } from "./types";

const LANGUAGE_STORAGE_KEY = "my_schedule_language";

const DICTIONARIES: Record<AppLanguage, Record<string, Record<string, string>>> = {
  en: en as unknown as Record<string, Record<string, string>>,
  es: es as unknown as Record<string, Record<string, string>>,
};

function readStoredLanguage(): AppLanguage {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const saved = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
      if (saved === "en" || saved === "es") {
        return saved;
      }
    }
  } catch {
    // Ignore storage read errors in restricted environments.
  }
  return "en";
}

function applyDocumentLang(lang: AppLanguage) {
  if (typeof document !== "undefined") {
    document.documentElement.lang = lang;
  }
}

interface LanguageState {
  language: AppLanguage;
  setLanguage: (language: AppLanguage) => void;
}

const initialLanguage = readStoredLanguage();
applyDocumentLang(initialLanguage);

export const useLanguageStore = create<LanguageState>((set) => ({
  language: initialLanguage,
  setLanguage: (language) => {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
      }
    } catch {
      // Ignore storage write errors.
    }
    applyDocumentLang(language);
    set({ language });
  },
}));

type Join<K, P> = K extends string
  ? P extends string
    ? `${K}.${P}`
    : never
  : never;

export type TranslationKey = {
  [NS in keyof TranslationDictionary]: Join<
    NS,
    keyof TranslationDictionary[NS]
  >;
}[keyof TranslationDictionary];

export function translate(
  language: AppLanguage,
  key: TranslationKey,
  vars?: Record<string, string | number>
): string {
  const [ns, field] = key.split(".") as [string, string];
  const dict = DICTIONARIES[language] ?? DICTIONARIES.en;
  const fallbackDict = DICTIONARIES.en;
  let template = dict[ns]?.[field] ?? fallbackDict[ns]?.[field] ?? key;

  if (vars) {
    for (const [varName, value] of Object.entries(vars)) {
      template = template.replaceAll(`{${varName}}`, String(value));
    }
  }
  return template;
}

export function useTranslation() {
  const language = useLanguageStore((s) => s.language);
  const setLanguage = useLanguageStore((s) => s.setLanguage);

  const t = (
    key: TranslationKey,
    vars?: Record<string, string | number>
  ): string => translate(language, key, vars);

  return { t, language, setLanguage };
}
