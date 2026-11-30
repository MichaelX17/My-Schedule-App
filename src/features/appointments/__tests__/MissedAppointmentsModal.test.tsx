import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { AppointmentDetail } from "@/services/appointments";
import { MissedAppointmentsModal } from "../components/MissedAppointmentsModal";

let mockMissed: AppointmentDetail[] = [];

vi.mock("../hooks/useAppointments", () => ({
  useUnacknowledgedMissedAppointments: () => ({ data: mockMissed }),
  useAcknowledgeMissedAppointments: () => ({
    isPending: false,
    mutateAsync: vi.fn(),
  }),
  useCompleteAppointment: () => ({
    isPending: false,
    mutateAsync: vi.fn(),
  }),
  useCancelAppointment: () => ({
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
        <MissedAppointmentsModal />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("MissedAppointmentsModal", () => {
  it("stays hidden when no unacknowledged missed appointments exist", () => {
    mockMissed = [];
    renderModal();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("displays modal with missed appointment details when cases exist", () => {
    mockMissed = [
      {
        id: "appt-missed-1",
        client_id: "c-1",
        client_name: "Marcus Holloway",
        client_is_archived: false,
        session_plan_id: null,
        session_plan_title: null,
        start_utc: "2026-11-29T10:00:00Z",
        end_utc: "2026-11-29T11:00:00Z",
        start_local: "2026-11-29T10:00",
        end_local: "2026-11-29T11:00",
        timezone: "UTC",
        status: "missed",
        notes: null,
        services: [
          {
            id: "as-1",
            appointment_id: "appt-missed-1",
            service_id: "s-1",
            service_name_snapshot: "Initial Assessment",
            service_description_snapshot: null,
            duration_minutes_snapshot: 60,
            sort_order: 0,
          },
        ],
        created_at: "2026-11-28T10:00:00Z",
        updated_at: "2026-11-29T11:05:00Z",
      },
    ];

    renderModal();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("1 Missed Appointment")).toBeInTheDocument();
    expect(screen.getByText("Marcus Holloway")).toBeInTheDocument();
    expect(screen.getByText("Mark Completed")).toBeInTheDocument();
  });
});
