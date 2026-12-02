import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
}

export interface SelectProps<T extends string = string> {
  id?: string;
  value: T;
  options: readonly SelectOption<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
  disabled?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyMessage?: string;
  size?: "sm" | "default";
  className?: string;
  popoverClassName?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-invalid"?: boolean;
}

interface PopoverMetrics {
  top?: number;
  bottom?: number;
  left: number;
  minWidth: number;
  maxWidth: number;
  maxHeight: number;
}

function measurePopover(trigger: HTMLElement | null): PopoverMetrics | null {
  if (!trigger || typeof window === "undefined") return null;
  const rect = trigger.getBoundingClientRect();
  const viewportWidth = window.innerWidth || 1024;
  const viewportHeight = window.innerHeight || 768;
  const margin = 8;
  const gap = 4;

  const spaceBelow = viewportHeight - rect.bottom - margin - gap;
  const spaceAbove = rect.top - margin - gap;
  const openUpward = spaceBelow < 200 && spaceAbove > spaceBelow;
  const availableHeight = openUpward ? spaceAbove : spaceBelow;
  const maxHeight = Math.min(260, Math.max(120, Math.floor(availableHeight)));

  const maxWidth = Math.max(160, viewportWidth - margin * 2);
  const minWidth = Math.min(Math.max(rect.width, 140), maxWidth);
  const left = Math.min(
    Math.max(margin, rect.left),
    Math.max(margin, viewportWidth - minWidth - margin)
  );

  return openUpward
    ? {
        bottom: viewportHeight - rect.top + gap,
        left,
        minWidth,
        maxWidth,
        maxHeight,
      }
    : {
        top: rect.bottom + gap,
        left,
        minWidth,
        maxWidth,
        maxHeight,
      };
}

/**
 * Cross-platform stylized dropdown selector rendered in React (never native OS
 * `<select>` popups) so Windows WebView2 and Linux WebKitGTK share identical
 * dark/light theming, rounded menus, keyboard navigation, and optional search.
 */
export function Select<T extends string = string>({
  id,
  value,
  options,
  onChange,
  placeholder = "Select…",
  disabled = false,
  searchable = false,
  searchPlaceholder = "Search…",
  emptyMessage = "No matching options.",
  size = "default",
  className,
  popoverClassName,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "aria-invalid": ariaInvalid,
}: SelectProps<T>) {
  const generatedId = useId();
  const listboxId = `${id ?? generatedId}-listbox`;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [metrics, setMetrics] = useState<PopoverMetrics | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!searchable || !q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        opt.value.toLowerCase().includes(q) ||
        (opt.description && opt.description.toLowerCase().includes(q))
    );
  }, [options, query, searchable]);

  const closeMenu = useCallback((returnFocus = false) => {
    setOpen(false);
    setQuery("");
    if (returnFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const openMenu = useCallback(() => {
    if (disabled) return;
    const selectedIdx = options.findIndex((opt) => opt.value === value);
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : 0);
    setQuery("");
    setMetrics(measurePopover(triggerRef.current));
    setOpen(true);
  }, [disabled, options, value]);

  const handleSelect = useCallback(
    (nextValue: T) => {
      onChange(nextValue);
      closeMenu(true);
    },
    [onChange, closeMenu]
  );

  // Keep popover aligned on resize/scroll and close on outside clicks.
  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (
        target &&
        (triggerRef.current?.contains(target) ||
          popoverRef.current?.contains(target))
      ) {
        return;
      }
      closeMenu(false);
    };

    const handleReposition = (event: Event) => {
      const target = event.target as Node | null;
      if (target && popoverRef.current?.contains(target)) {
        return;
      }
      setMetrics(measurePopover(triggerRef.current));
    };

    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
  }, [open, closeMenu]);

  // Focus search input (if searchable) and scroll selected item into view on open.
  useEffect(() => {
    if (!open) return;
    if (searchable) {
      searchInputRef.current?.focus();
    }
    const selectedEl = listRef.current?.querySelector<HTMLElement>(
      '[aria-selected="true"]'
    );
    selectedEl?.scrollIntoView?.({ block: "nearest" });
  }, [open, searchable]);

  const clampedActiveIndex =
    filteredOptions.length === 0
      ? -1
      : Math.min(Math.max(activeIndex, 0), filteredOptions.length - 1);

  const handleNavigationKey = (
    event: KeyboardEvent<HTMLButtonElement | HTMLInputElement>,
    isSearchInput: boolean
  ) => {
    if (event.key === "Escape") {
      if (open) {
        event.preventDefault();
        event.stopPropagation();
        closeMenu(true);
      }
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) {
        openMenu();
        return;
      }
      if (filteredOptions.length > 0) {
        setActiveIndex((prev) => (prev + 1) % filteredOptions.length);
      }
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        openMenu();
        return;
      }
      if (filteredOptions.length > 0) {
        setActiveIndex(
          (prev) =>
            (prev - 1 + filteredOptions.length) % filteredOptions.length
        );
      }
      return;
    }

    if (event.key === "Home" && open && !isSearchInput) {
      event.preventDefault();
      setActiveIndex(0);
      return;
    }

    if (event.key === "End" && open && !isSearchInput) {
      event.preventDefault();
      if (filteredOptions.length > 0) {
        setActiveIndex(filteredOptions.length - 1);
      }
      return;
    }

    if (event.key === "Enter" || (!isSearchInput && event.key === " ")) {
      event.preventDefault();
      if (!open) {
        openMenu();
        return;
      }
      const chosen =
        clampedActiveIndex >= 0
          ? filteredOptions[clampedActiveIndex]
          : undefined;
      if (chosen) {
        handleSelect(chosen.value);
      }
    }
  };

  const popoverStyle: CSSProperties = metrics
    ? {
        position: "fixed",
        left: metrics.left,
        minWidth: metrics.minWidth,
        maxWidth: metrics.maxWidth,
        ...(metrics.top !== undefined
          ? { top: metrics.top }
          : { bottom: metrics.bottom }),
      }
    : {
        position: "fixed",
        top: 0,
        left: 0,
        minWidth: 160,
      };

  const listMaxHeight = metrics
    ? Math.max(96, metrics.maxHeight - (searchable ? 46 : 0))
    : 220;

  return (
    <div className={cn("relative", className)}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-invalid={ariaInvalid}
        disabled={disabled}
        onClick={() => {
          if (open) {
            closeMenu(false);
          } else {
            openMenu();
          }
        }}
        onKeyDown={(e) => handleNavigationKey(e, false)}
        className={cn(
          "flex w-full items-center justify-between gap-2 rounded-lg border border-input bg-card text-left text-foreground shadow-2xs transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:border-ring cursor-pointer disabled:cursor-not-allowed disabled:opacity-50",
          size === "sm" ? "h-8 px-2.5 text-xs" : "h-9 px-3 text-sm"
        )}
      >
        <span
          className={cn(
            "min-w-0 flex-1 truncate",
            !selectedOption && "text-muted-foreground"
          )}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={cn(
            "shrink-0 text-muted-foreground transition-transform duration-150",
            size === "sm" ? "size-3.5" : "size-4",
            open && "rotate-180"
          )}
          aria-hidden="true"
        />
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            style={popoverStyle}
            className={cn(
              "z-[100] overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-lg",
              popoverClassName
            )}
          >
            {searchable && (
              <div className="border-b border-border p-1.5">
                <div className="relative flex items-center">
                  <Search
                    className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <input
                    ref={searchInputRef}
                    type="text"
                    autoComplete="off"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setActiveIndex(0);
                    }}
                    onKeyDown={(e) => handleNavigationKey(e, true)}
                    placeholder={searchPlaceholder}
                    aria-label={searchPlaceholder}
                    className="h-8 w-full rounded-md border border-input bg-card pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  {query && (
                    <button
                      type="button"
                      aria-label="Clear search"
                      onClick={() => {
                        setQuery("");
                        setActiveIndex(0);
                        searchInputRef.current?.focus();
                      }}
                      className="absolute right-1.5 rounded p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      <X className="size-3" />
                    </button>
                  )}
                </div>
              </div>
            )}

            <div
              ref={listRef}
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel ? `${ariaLabel} options` : undefined}
              style={{ maxHeight: listMaxHeight }}
              className="overflow-y-auto p-1"
            >
              {filteredOptions.length === 0 ? (
                <p className="px-3 py-2.5 text-center text-xs text-muted-foreground">
                  {emptyMessage}
                </p>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isActive = idx === clampedActiveIndex;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => handleSelect(opt.value)}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left transition-colors cursor-pointer",
                        size === "sm" ? "text-xs" : "text-sm",
                        isSelected
                          ? "bg-accent text-accent-foreground font-medium"
                          : isActive
                            ? "bg-accent/60 text-foreground"
                            : "text-foreground hover:bg-accent/60"
                      )}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{opt.label}</span>
                        {opt.description && (
                          <span className="block truncate text-xs text-muted-foreground">
                            {opt.description}
                          </span>
                        )}
                      </span>
                      {isSelected && (
                        <Check
                          className="size-4 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
