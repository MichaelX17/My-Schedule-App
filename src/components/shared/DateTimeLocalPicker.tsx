import { useMemo } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatFriendlyTime } from "@/lib/dateTimeFormat";
import { useThemeStore } from "@/stores/theme.store";

interface DateTimeLocalPickerProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  /** Interval in minutes for the time selector (default 15). */
  stepMinutes?: number;
}

function buildTimeOptions(
  stepMinutes: number,
  currentHm: string
): string[] {
  const slots = new Set<string>();
  for (let m = 0; m < 24 * 60; m += stepMinutes) {
    const h = String(Math.floor(m / 60)).padStart(2, "0");
    const min = String(m % 60).padStart(2, "0");
    slots.add(`${h}:${min}`);
  }
  if (/^\d{2}:\d{2}$/.test(currentHm)) {
    slots.add(currentHm);
  }
  return Array.from(slots).sort();
}

function parseDateTimeLocal(value: string): {
  date: string;
  hm: string;
} {
  const [datePart = "", timePart = ""] = value.split("T");
  const [rawHour = "09", rawMinute = "00"] = timePart.split(":");
  const hNum = Math.min(23, Math.max(0, Number(rawHour) || 0));
  const mNum = Math.min(59, Math.max(0, Number(rawMinute) || 0));
  const hm = `${String(hNum).padStart(2, "0")}:${String(mNum).padStart(2, "0")}`;
  return { date: datePart, hm };
}

/**
 * Cross-platform Date + friendly Time picker that outputs `YYYY-MM-DDTHH:MM`.
 * Uses 15-minute intervals formatted in 12h or 24h clock time so everyday users
 * do not need to scroll through 60 minutes or convert 24-hour military times.
 */
export function DateTimeLocalPicker({
  id,
  label,
  value,
  onChange,
  required = false,
  stepMinutes = 15,
}: DateTimeLocalPickerProps) {
  const timeFormat = useThemeStore((s) => s.timeFormat);
  const use24Hour = timeFormat === "24h";
  const { date, hm } = parseDateTimeLocal(value);

  const timeOptions = useMemo(
    () => buildTimeOptions(stepMinutes, hm),
    [stepMinutes, hm]
  );

  const emit = (nextDate: string, nextHm: string) => {
    if (!nextDate) {
      onChange("");
      return;
    }
    onChange(`${nextDate}T${nextHm}`);
  };

  return (
    <div className="space-y-1.5">
      <Label htmlFor={`${id}-date`}>
        {label}
        {required && (
          <>
            {" "}
            <span className="text-destructive">*</span>
          </>
        )}
      </Label>
      <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
        <Input
          id={`${id}-date`}
          aria-label={`${label} Date`}
          type="date"
          value={date}
          onChange={(e) => emit(e.target.value, hm)}
          className="min-w-0 flex-1"
        />
        <select
          id={`${id}-time`}
          aria-label={`${label} Time`}
          value={hm}
          onChange={(e) => emit(date, e.target.value)}
          className="h-9 w-full sm:w-36 shrink-0 rounded-lg border border-input bg-card px-3 text-sm text-foreground shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {timeOptions.map((slot) => (
            <option key={slot} value={slot}>
              {formatFriendlyTime(slot, use24Hour)}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
