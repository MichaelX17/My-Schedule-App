import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { formatRangeHeading } from "@/features/calendar/utils/calendarDate";
import { OnboardingWizard } from "@/features/onboarding/OnboardingWizard";
import {
  formatFriendlyDate,
  getTimeOfDayGreeting,
} from "@/lib/dateTimeFormat";
import { translate, useLanguageStore } from "../index";
import { en } from "../translations/en";
import { es } from "../translations/es";

vi.mock("@/features/onboarding/hooks/useBusinessProfile", () => ({
  useCreateBusinessProfile: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

describe("i18n (English & Spanish)", () => {
  afterEach(() => {
    useLanguageStore.getState().setLanguage("en");
  });

  it("maintains full non-empty key parity between English and Spanish dictionaries", () => {
    const enNamespaces = Object.keys(en).sort();
    const esNamespaces = Object.keys(es).sort();
    expect(esNamespaces).toEqual(enNamespaces);

    for (const ns of enNamespaces as (keyof typeof en)[]) {
      const enKeys = Object.keys(en[ns]).sort();
      const esKeys = Object.keys(es[ns]).sort();
      expect(esKeys).toEqual(enKeys);

      for (const k of enKeys) {
        const esVal = (es[ns] as Record<string, string>)[k];
        expect(typeof esVal).toBe("string");
        expect(esVal?.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it("interpolates variables and formats Spanish dates and greetings", () => {
    expect(
      translate("es", "nav.unreadNotifications", { count: 4 })
    ).toBe("4 notificaciones sin leer");
    expect(
      translate("en", "nav.unreadNotifications", { count: 4 })
    ).toBe("4 unread notifications");

    expect(
      formatFriendlyDate("2026-11-30", {
        todayYmd: "2026-11-30",
        language: "es",
      })
    ).toBe("Hoy");
    expect(
      formatFriendlyDate("2026-12-01", {
        todayYmd: "2026-11-30",
        language: "es",
      })
    ).toBe("Mañana");
    expect(
      formatRangeHeading("month", "2026-06-15", "2026-06-01", "2026-06-30", "es")
    ).toBe("Junio 2026");
    expect(
      getTimeOfDayGreeting(new Date(2026, 10, 30, 10, 0), "es")
    ).toBe("Buenos días");
  });

  it("allows switching language live between English and Spanish in OnboardingWizard", async () => {
    const user = userEvent.setup();
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <OnboardingWizard detectedTimezone="Europe/Madrid" />
      </QueryClientProvider>
    );

    expect(
      screen.getByRole("heading", { name: "Welcome to My Schedule App" })
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Español" }));

    expect(
      screen.getByRole("heading", { name: "Bienvenido a My Schedule App" })
    ).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("es");

    await user.click(screen.getByRole("button", { name: "English" }));

    expect(
      screen.getByRole("heading", { name: "Welcome to My Schedule App" })
    ).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("en");
  });
});
