import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "../AppShell";

const mockExitApp = vi.fn<() => Promise<void>>();

vi.mock("@/services/tauri", () => ({
  isTauriRuntime: () => true,
  exitApp: () => mockExitApp(),
}));

vi.mock("@/features/onboarding/hooks/useBusinessProfile", () => ({
  useOnboardingStatus: () => ({
    data: {
      completed: true,
      detected_timezone: "Europe/Madrid",
      business: { name: "Studio Test", logo_filename: null, timezone: "Europe/Madrid" },
    },
  }),
  useBusinessLogo: () => ({ data: null }),
}));

vi.mock("@/features/reminders/hooks/useReminders", () => ({
  useReminderEventsSubscription: () => {},
  useUnreadNotificationCount: () => ({ data: 3 }),
  useNotificationsList: () => ({ data: [] }),
  useMarkNotificationRead: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useMarkAllNotificationsRead: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
  }),
  useDismissNotification: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock("@/features/appointments/hooks/useAppointments", () => ({
  useMissedAppointmentsSubscription: () => {},
  useUnacknowledgedMissedAppointments: () => ({ data: [] }),
  useAcknowledgeMissedAppointments: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
  }),
  useCompleteAppointment: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useCancelAppointment: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock("@/features/settings/hooks/useAppSettings", () => ({
  useUpdateAppSettings: () => ({ mutateAsync: vi.fn().mockResolvedValue(undefined) }),
}));

function renderShell(initialEntry = "/calendar") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/" element={<div>Dashboard</div>} />
            <Route path="/calendar" element={<div>Calendar</div>} />
            <Route path="/reminders" element={<div>Reminders</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("AppShell", () => {
  beforeEach(() => {
    mockExitApp.mockReset().mockResolvedValue(undefined);
  });

  it("highlights the active screen using the theme primary accent color", () => {
    renderShell("/calendar");

    const calendarLink = screen.getByRole("link", { name: "Calendar" });
    expect(calendarLink.className).toContain("bg-primary");
    expect(calendarLink.className).toContain("text-primary-foreground");

    const dashboardLink = screen.getByRole("link", { name: "Home" });
    expect(dashboardLink.className).not.toContain("bg-primary");
  });

  it("exits the application when clicking the sidebar Quit App button", async () => {
    const user = userEvent.setup();
    renderShell("/");

    await user.click(screen.getByRole("button", { name: "Quit App" }));
    expect(mockExitApp).toHaveBeenCalledTimes(1);
  });
});
