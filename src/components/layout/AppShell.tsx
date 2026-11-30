import { NavLink, Outlet } from "react-router-dom";
import {
  BarChart3,
  Bell,
  Briefcase,
  CalendarClock,
  CalendarDays,
  DatabaseBackup,
  Home,
  LogOut,
  Moon,
  Settings,
  Sun,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  useBusinessLogo,
  useOnboardingStatus,
} from "@/features/onboarding/hooks/useBusinessProfile";
import { MissedAppointmentsModal } from "@/features/appointments/components/MissedAppointmentsModal";
import { useMissedAppointmentsSubscription } from "@/features/appointments/hooks/useAppointments";
import { NotificationToastBanner } from "@/features/reminders/components/NotificationToastBanner";
import { ReminderAlertModal } from "@/features/reminders/components/ReminderAlertModal";
import {
  useReminderEventsSubscription,
  useUnreadNotificationCount,
} from "@/features/reminders/hooks/useReminders";
import { useUpdateAppSettings } from "@/features/settings/hooks/useAppSettings";
import { exitApp, isTauriRuntime } from "@/services/tauri";
import { useThemeStore } from "@/stores/theme.store";

export function AppShell() {
  useReminderEventsSubscription();
  useMissedAppointmentsSubscription();
  const { data: status } = useOnboardingStatus();
  const business = status?.business ?? null;
  const { data: logo } = useBusinessLogo(Boolean(business?.logo_filename));
  const { data: unreadCount = 0 } = useUnreadNotificationCount();
  const { mode, setMode } = useThemeStore();
  const updateSettings = useUpdateAppSettings();

  const toggleTheme = () => {
    const nextMode = mode === "dark" ? "light" : "dark";
    setMode(nextMode);
    void updateSettings.mutateAsync({ theme_mode: nextMode }).catch(() => {});
  };

  const handleExitApp = () => {
    if (isTauriRuntime()) {
      void exitApp();
    }
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2.5 shrink-0 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors ${
      isActive
        ? "bg-primary text-primary-foreground shadow-xs"
        : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
    }`;

  return (
    <div className="h-screen overflow-hidden bg-background text-foreground flex flex-col sm:flex-row">
      <aside className="w-full sm:w-60 shrink-0 sm:h-full border-b sm:border-b-0 sm:border-r border-border bg-card flex flex-col overflow-hidden">
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-4 border-b border-border">
          <div className="flex items-center gap-2.5 min-w-0">
            {logo ? (
              <img
                src={logo.data_url}
                alt=""
                className="size-8 rounded-md object-cover border border-border shrink-0"
              />
            ) : (
              <img
                src="/app-logo.png"
                alt="My Schedule App"
                className="size-8 rounded-md object-cover shrink-0"
              />
            )}
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate">
                {business?.name ?? "My Schedule App"}
              </p>
              <p className="text-[11px] text-muted-foreground truncate">
                My Schedule App
              </p>
            </div>
          </div>

          <Button
            variant="ghost"
            size="icon"
            onClick={toggleTheme}
            aria-label="Toggle theme"
          >
            {mode === "dark" ? (
              <Sun className="size-4" />
            ) : (
              <Moon className="size-4" />
            )}
          </Button>
        </div>

        <nav
          aria-label="Main navigation"
          className="p-2 flex sm:flex-col gap-1 overflow-x-auto sm:overflow-x-visible sm:overflow-y-auto flex-1"
        >
          <NavLink to="/" end className={navLinkClass}>
            <Home className="size-4" />
            <span>Dashboard</span>
          </NavLink>

          <NavLink to="/calendar" className={navLinkClass}>
            <CalendarDays className="size-4" />
            <span>Calendar</span>
          </NavLink>

          <NavLink to="/appointments" className={navLinkClass}>
            <CalendarClock className="size-4" />
            <span>Appointments</span>
          </NavLink>

          <NavLink to="/clients" className={navLinkClass}>
            <Users className="size-4" />
            <span>Clients</span>
          </NavLink>

          <NavLink to="/services" className={navLinkClass}>
            <Briefcase className="size-4" />
            <span>Services</span>
          </NavLink>

          <NavLink
            to="/reminders"
            className={({ isActive }) =>
              `flex items-center justify-between gap-2 shrink-0 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span className="flex items-center gap-2.5">
                  <Bell className="size-4" />
                  <span>Reminders</span>
                </span>
                {unreadCount > 0 && (
                  <span
                    aria-label={`${unreadCount} unread notifications`}
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                      isActive
                        ? "bg-primary-foreground text-primary"
                        : "bg-primary text-primary-foreground"
                    }`}
                  >
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </>
            )}
          </NavLink>

          <NavLink to="/reports" className={navLinkClass}>
            <BarChart3 className="size-4" />
            <span>Reports</span>
          </NavLink>

          <NavLink to="/backups" className={navLinkClass}>
            <DatabaseBackup className="size-4" />
            <span>Backups &amp; Exports</span>
          </NavLink>

          <NavLink to="/settings" className={navLinkClass}>
            <Settings className="size-4" />
            <span>Settings</span>
          </NavLink>
        </nav>

        <div className="shrink-0 p-2 shadow-[0_-1px_0_rgb(128_128_128/0.12)]">
          <button
            type="button"
            onClick={handleExitApp}
            className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <LogOut className="size-4" />
            <span>Exit</span>
          </button>
        </div>
      </aside>

      <main className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
        <NotificationToastBanner />
        <Outlet />
      </main>
      <ReminderAlertModal />
      <MissedAppointmentsModal />
    </div>
  );
}
