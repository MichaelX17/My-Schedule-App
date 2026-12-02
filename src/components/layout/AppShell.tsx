import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import {
  BarChart3,
  Bell,
  Briefcase,
  CalendarClock,
  CalendarDays,
  Home,
  Moon,
  Plus,
  Power,
  Settings,
  Sun,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { MissedAppointmentsModal } from "@/features/appointments/components/MissedAppointmentsModal";
import { QuickAppointmentModal } from "@/features/appointments/components/QuickAppointmentModal";
import { useMissedAppointmentsSubscription } from "@/features/appointments/hooks/useAppointments";
import {
  useBusinessLogo,
  useOnboardingStatus,
} from "@/features/onboarding/hooks/useBusinessProfile";
import { NotificationToastBanner } from "@/features/reminders/components/NotificationToastBanner";
import { ReminderAlertModal } from "@/features/reminders/components/ReminderAlertModal";
import {
  useReminderEventsSubscription,
  useUnreadNotificationCount,
} from "@/features/reminders/hooks/useReminders";
import { useUpdateAppSettings } from "@/features/settings/hooks/useAppSettings";
import { useTranslation } from "@/i18n";
import { exitApp, isTauriRuntime } from "@/services/tauri";
import { useThemeStore } from "@/stores/theme.store";

export function AppShell() {
  useReminderEventsSubscription();
  useMissedAppointmentsSubscription();
  const { t } = useTranslation();
  const [quickBookOpen, setQuickBookOpen] = useState(false);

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
    `flex items-center gap-2.5 shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
      isActive
        ? "bg-primary text-primary-foreground shadow-2xs"
        : "text-muted-foreground hover:bg-accent/70 hover:text-foreground"
    }`;

  return (
    <div className="h-screen overflow-hidden bg-background text-foreground flex flex-col sm:flex-row">
      <aside className="w-full sm:w-56 xl:w-64 shrink-0 sm:h-full border-b sm:border-b-0 sm:border-r border-border bg-card flex flex-col overflow-hidden">
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-3.5 border-b border-border">
          <div className="flex items-center gap-2.5 min-w-0">
            {logo ? (
              <img
                src={logo.data_url}
                alt=""
                className="size-8 rounded-lg object-cover border border-border shrink-0"
              />
            ) : (
              <img
                src="/app-logo.png"
                alt="My Schedule App"
                className="size-8 rounded-lg object-cover shrink-0"
              />
            )}
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate">
                {business?.name ?? t("common.appName")}
              </p>
              <p className="text-[11px] text-muted-foreground truncate">
                {t("common.appName")}
              </p>
            </div>
          </div>

          <Button
            variant="ghost"
            size="icon"
            onClick={toggleTheme}
            aria-label={t("nav.toggleTheme")}
            title={
              mode === "dark" ? t("nav.switchToLight") : t("nav.switchToDark")
            }
          >
            {mode === "dark" ? (
              <Sun className="size-4" />
            ) : (
              <Moon className="size-4" />
            )}
          </Button>
        </div>

        {/* Always-available primary action */}
        <div className="shrink-0 px-3 pt-3 pb-1 hidden sm:block">
          <Button
            className="w-full justify-center"
            onClick={() => setQuickBookOpen(true)}
          >
            <Plus className="size-4" />
            {t("common.newAppointment")}
          </Button>
        </div>

        <nav
          aria-label="Main navigation"
          className="p-2 sm:px-3 sm:py-2 flex sm:flex-col gap-1 overflow-x-auto sm:overflow-x-visible sm:overflow-y-auto flex-1"
        >
          <p className="hidden sm:block px-3 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80">
            {t("nav.daily")}
          </p>

          <NavLink to="/" end className={navLinkClass}>
            <Home className="size-4" />
            <span>{t("nav.home")}</span>
          </NavLink>

          <NavLink to="/calendar" className={navLinkClass}>
            <CalendarDays className="size-4" />
            <span>{t("nav.calendar")}</span>
          </NavLink>

          <NavLink to="/appointments" className={navLinkClass}>
            <CalendarClock className="size-4" />
            <span>{t("nav.appointments")}</span>
          </NavLink>

          <NavLink to="/clients" className={navLinkClass}>
            <Users className="size-4" />
            <span>{t("nav.clients")}</span>
          </NavLink>

          <NavLink to="/services" className={navLinkClass}>
            <Briefcase className="size-4" />
            <span>{t("nav.services")}</span>
          </NavLink>

          <p className="hidden sm:block px-3 pt-4 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80">
            {t("nav.manage")}
          </p>

          <NavLink
            to="/reminders"
            className={({ isActive }) =>
              `flex items-center justify-between gap-2 shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "text-muted-foreground hover:bg-accent/70 hover:text-foreground"
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span className="flex items-center gap-2.5">
                  <Bell className="size-4" />
                  <span>{t("nav.notifications")}</span>
                </span>
                {unreadCount > 0 && (
                  <span
                    aria-label={t("nav.unreadNotifications", {
                      count: unreadCount,
                    })}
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
            <span>{t("nav.reports")}</span>
          </NavLink>

          <NavLink to="/settings" className={navLinkClass}>
            <Settings className="size-4" />
            <span>{t("nav.settings")}</span>
          </NavLink>
        </nav>

        <div className="shrink-0 p-2 sm:px-3 border-t border-border">
          <button
            type="button"
            onClick={handleExitApp}
            title={t("nav.quitAppTooltip")}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
          >
            <Power className="size-4" />
            <span>{t("nav.quitApp")}</span>
          </button>
        </div>
      </aside>

      <main className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
        <NotificationToastBanner />
        <Outlet />
      </main>
      <ReminderAlertModal />
      <MissedAppointmentsModal />
      {quickBookOpen && (
        <QuickAppointmentModal onClose={() => setQuickBookOpen(false)} />
      )}
    </div>
  );
}
