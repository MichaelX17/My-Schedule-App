import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search, UserPlus, X } from "lucide-react";
import { useTranslation } from "@/i18n";
import type { Client } from "@/services/clients";

interface ClientComboboxProps {
  id: string;
  clients: Client[];
  value: string;
  onChange: (clientId: string) => void;
  onCreateNew?: (prefillName: string) => void;
  placeholder?: string;
}

/**
 * Searchable client selector so non-technical users can quickly type a client's
 * name or phone number instead of scrolling a long unsearchable dropdown.
 */
export function ClientCombobox({
  id,
  clients,
  value,
  onChange,
  onCreateNew,
  placeholder,
}: ClientComboboxProps) {
  const { t } = useTranslation();
  const effectivePlaceholder =
    placeholder ?? t("appointments.searchClientPlaceholder");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const selectedClient = useMemo(
    () => clients.find((c) => c.id === value) ?? null,
    [clients, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter(
      (c) =>
        c.full_name.toLowerCase().includes(q) ||
        (c.phone && c.phone.toLowerCase().includes(q)) ||
        (c.email && c.email.toLowerCase().includes(q))
    );
  }, [clients, query]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  const handleSelect = (clientId: string) => {
    onChange(clientId);
    setOpen(false);
    setQuery("");
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="relative flex items-center">
        <Search
          className="pointer-events-none absolute left-3 size-4 text-muted-foreground"
          aria-hidden="true"
        />
        <input
          ref={inputRef}
          id={id}
          type="text"
          autoComplete="off"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-listbox`}
          aria-autocomplete="list"
          value={open ? query : selectedClient ? selectedClient.full_name : ""}
          placeholder={
            clients.length === 0
              ? t("appointments.noClientsYetPlaceholder")
              : selectedClient
                ? selectedClient.full_name
                : effectivePlaceholder
          }
          onFocus={() => {
            setOpen(true);
            setQuery("");
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setOpen(false);
              setQuery("");
              inputRef.current?.blur();
            } else if (e.key === "Enter" && open && filtered[0]) {
              e.preventDefault();
              handleSelect(filtered[0].id);
            }
          }}
          className="flex h-9 w-full rounded-lg border border-input bg-card pl-9 pr-14 py-1 text-sm text-foreground shadow-2xs transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />

        <div className="absolute right-2 flex items-center gap-0.5">
          {open && query && (
            <button
              type="button"
              aria-label="Clear client search"
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
              className="rounded p-1 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="size-3.5" />
            </button>
          )}
          <button
            type="button"
            aria-label="Toggle client list"
            tabIndex={-1}
            onClick={() => {
              setOpen((prev) => !prev);
              if (!open) {
                inputRef.current?.focus();
              }
            }}
            className="rounded p-1 text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <ChevronDown
              className={`size-4 transition-transform ${open ? "rotate-180" : ""}`}
            />
          </button>
        </div>
      </div>

      {open && (
        <div
          id={`${id}-listbox`}
          role="listbox"
          aria-label="Clients"
          className="absolute z-30 mt-1.5 w-full max-h-56 overflow-y-auto rounded-lg border border-border bg-popover p-1 shadow-lg"
        >
          {filtered.length === 0 ? (
            <p className="px-3 py-2.5 text-xs text-muted-foreground text-center">
              {clients.length === 0
                ? t("appointments.noClientsSaved")
                : t("appointments.noClientsMatched", { query })}
            </p>
          ) : (
            filtered.map((client) => {
              const isSelected = client.id === value;
              return (
                <button
                  key={client.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => handleSelect(client.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-sm transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-accent text-accent-foreground font-medium"
                      : "text-foreground hover:bg-accent/60"
                  }`}
                >
                  <span className="min-w-0 truncate">
                    <span className="block truncate">{client.full_name}</span>
                    {client.phone && (
                      <span className="block text-xs text-muted-foreground truncate">
                        {client.phone}
                      </span>
                    )}
                  </span>
                  {isSelected && (
                    <Check className="size-4 text-primary shrink-0" />
                  )}
                </button>
              );
            })
          )}

          {onCreateNew && (
            <div className="mt-1 border-t border-border pt-1">
              <button
                type="button"
                onClick={() => {
                  const nameToPrefill = query.trim();
                  setOpen(false);
                  setQuery("");
                  onCreateNew(nameToPrefill);
                }}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs font-medium text-primary hover:bg-accent/70 transition-colors cursor-pointer"
              >
                <UserPlus className="size-3.5 shrink-0" />
                <span>
                  {query.trim()
                    ? t("appointments.addNewClientNamed", {
                        name: query.trim(),
                      })
                    : t("appointments.addNewClientOption")}
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
