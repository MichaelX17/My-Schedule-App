import { useClientsList } from "@/features/clients/hooks/useClients";
import { useOnboardingStatus } from "@/features/onboarding/hooks/useBusinessProfile";
import { useServicesList } from "@/features/services/hooks/useServices";
import { AppointmentFormDialog } from "./AppointmentFormDialog";
import {
  useCreateAppointment,
  useSessionPlansList,
} from "../hooks/useAppointments";

interface QuickAppointmentModalProps {
  onClose: () => void;
}

/**
 * Self-contained booking modal mounted only when triggered from the sidebar
 * so clients, services, and plans are loaded on demand.
 */
export function QuickAppointmentModal({ onClose }: QuickAppointmentModalProps) {
  const { data: onboarding } = useOnboardingStatus();
  const { data: clientsData } = useClientsList({
    filter: "active",
    limit: 200,
    offset: 0,
  });
  const { data: servicesData } = useServicesList({ filter: "active" });
  const { data: plans = [] } = useSessionPlansList({});
  const createAppointment = useCreateAppointment();

  const timezone = onboarding?.business?.timezone ?? "UTC";

  return (
    <AppointmentFormDialog
      open
      mode="create"
      clients={clientsData?.items ?? []}
      services={servicesData?.items ?? []}
      sessionPlans={plans}
      businessTimezone={timezone}
      isSubmitting={createAppointment.isPending}
      onClose={onClose}
      onCreate={async (input) => {
        await createAppointment.mutateAsync(input);
      }}
    />
  );
}
