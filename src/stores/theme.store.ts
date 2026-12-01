import { create } from "zustand";
import type { AccentColor, ThemeMode } from "@/services/settings";

export type { AccentColor, ThemeMode };
export type TimeFormat = "12h" | "24h";

const TIME_FORMAT_STORAGE_KEY = "my_schedule_time_format";

function readStoredTimeFormat(): TimeFormat {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const saved = window.localStorage.getItem(TIME_FORMAT_STORAGE_KEY);
      if (saved === "12h" || saved === "24h") {
        return saved;
      }
    }
  } catch {
    // Ignore storage read errors in restricted environments.
  }
  return "12h";
}

interface ThemeState {
  mode: ThemeMode;
  accent: AccentColor;
  timeFormat: TimeFormat;
  setMode: (mode: ThemeMode) => void;
  setAccent: (accent: AccentColor) => void;
  setTimeFormat: (format: TimeFormat) => void;
}

export const useThemeStore = create<ThemeState>((set) => ({
  mode: "system",
  accent: "slate",
  timeFormat: readStoredTimeFormat(),
  setMode: (mode) => set({ mode }),
  setAccent: (accent) => set({ accent }),
  setTimeFormat: (timeFormat) => {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.setItem(TIME_FORMAT_STORAGE_KEY, timeFormat);
      }
    } catch {
      // Ignore storage write errors.
    }
    set({ timeFormat });
  },
}));
