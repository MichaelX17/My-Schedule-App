import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, CalendarClock, Check, CheckCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/i18n";
import type { NotificationItem, NotificationKind } from "@/services/reminders";
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotificationsList,
} from "../hooks/useReminders";

export function ReminderAlertModal() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const reminderKindLabel = (kind: NotificationKind): string => {
    switch (kind) {
      case "one_day_before":
        return t("reminders.kindOneDay");
      case "one_hour_before":
        return t("reminders.kindOneHour");
      case "day_of_launch":
        return t("common.today");
    }
  };
  const { data: notifications = [] } = useNotificationsList(false);
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();
  const [closedModalIds, setClosedModalIds] = useState<string[]>([]);

  const activeAlerts = useMemo<NotificationItem[]>(
    () =>
      notifications.filter(
        (n) => !n.is_read && !n.is_dismissed && !closedModalIds.includes(n.id)
      ),
    [notifications, closedModalIds]
  );

  const isOpen = activeAlerts.length > 0;

  const handleCloseModal = () => {
    setClosedModalIds((prev) => {
      const next = new Set(prev);
      for (const item of activeAlerts) {
        next.add(item.id);
      }
      return Array.from(next);
    });
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setClosedModalIds((prev) => {
          const next = new Set(prev);
          for (const item of activeAlerts) {
            next.add(item.id);
          }
          return Array.from(next);
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, activeAlerts]);

  if (!isOpen) return null;

  const handleViewAppointment = async (item: NotificationItem) => {
    try {
      await markRead.mutateAsync(item.id);
    } catch {
      // Proceed to appointment even if mark-read fails transiently.
    }
    if (item.appointment_id) {
      navigate(`/appointments/${item.appointment_id}`);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="reminder-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div className="w-full max-w-lg max-h-[85vh] flex flex-col rounded-xl border border-border bg-card text-card-foreground shadow-xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="size-9 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Bell className="size-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="reminder-modal-title"
                className="text-base font-semibold truncate"
              >
                {activeAlerts.length === 1
                  ? t("reminders.modalSingleTitle")
                  : t("reminders.modalManyTitle", {
                      count: activeAlerts.length,
                    })}
              </h2>
              <p className="text-xs text-muted-foreground">
                {t("reminders.modalSubtitle")}
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={handleCloseModal}
            aria-label="Close reminder modal"
          >
            <X className="size-4" />
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {activeAlerts.map((item) => (
            <div
              key={item.id}
              className="rounded-lg border border-border bg-muted/30 p-3.5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold">{item.title}</span>
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                  {reminderKindLabel(item.kind)}
                </span>
                {item.os_delivery_status === "delivered" && (
                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                    {t("reminders.badgeSystemNotified")}
                  </span>
                )}
              </div>

              <p className="text-sm text-foreground">{item.body}</p>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                {item.appointment_id && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={markRead.isPending}
                    onClick={() => void handleViewAppointment(item)}
                  >
                    <CalendarClock className="size-3.5" />
                    {t("reminders.viewAppointment")}
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={markRead.isPending}
                  onClick={() => void markRead.mutateAsync(item.id)}
                >
                  <Check className="size-3.5" />
                  {t("reminders.acknowledge")}
                </Button>
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border px-5 py-3.5 shrink-0 bg-muted/20">
          {activeAlerts.length > 1 ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={markAllRead.isPending}
              onClick={() => void markAllRead.mutateAsync()}
            >
              <CheckCheck className="size-4" />
              {t("reminders.markAllRead")}
            </Button>
          ) : (
            <span />
          )}
          <Button type="button" variant="outline" size="sm" onClick={handleCloseModal}>
            {t("common.close")}
          </Button>
        </div>
      </div>
    </div>
  );
}
