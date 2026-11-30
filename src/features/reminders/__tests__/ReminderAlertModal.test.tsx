import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { NotificationItem } from "@/services/reminders";
import { ReminderAlertModal } from "../components/ReminderAlertModal";

let mockNotifications: NotificationItem[] = [];

vi.mock("../hooks/useReminders", () => ({
  useNotificationsList: () => ({ data: mockNotifications }),
  useMarkNotificationRead: () => ({
    isPending: false,
    mutateAsync: vi.fn(),
  }),
  useMarkAllNotificationsRead: () => ({
    isPending: false,
    mutateAsync: vi.fn(),
  }),
}));

function renderModal() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ReminderAlertModal />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("ReminderAlertModal", () => {
  it("does not render when there are no unread notifications", () => {
    mockNotifications = [];
    renderModal();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("renders modal with OS delivery badge for unread reminder notifications", () => {
    mockNotifications = [
      {
        id: "n-1",
        reminder_id: "r-1",
        appointment_id: "a-1",
        kind: "one_hour_before",
        idempotency_key: "k-1",
        title: "Appointment in 1 Hour",
        body: "Elena Vance — today at 14:00 (Consultation)",
        is_read: false,
        is_dismissed: false,
        os_delivery_status: "delivered",
        os_delivery_error: null,
        created_at: "2026-11-30T13:00:00Z",
        read_at: null,
        dismissed_at: null,
      },
    ];
    renderModal();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Appointment in 1 Hour")).toBeInTheDocument();
    expect(screen.getByText("System notified")).toBeInTheDocument();
    expect(screen.getByText("View Appointment")).toBeInTheDocument();
  });
});
