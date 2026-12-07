"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Search,
  Loader2,
  Mail,
  Calendar,
  CornerDownLeft,
  type LucideIcon,
} from "lucide-react";

import { searchEmails } from "@/lib/api/gmail";
import { searchEvents } from "@/lib/api/calendar";

export interface CommandItem {
  id: string;
  label: string;
  hint?: string;
  group: string;
  icon: LucideIcon;
  keywords?: string;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  staticItems: CommandItem[];
  gmailConnected: boolean;
  calendarConnected: boolean;
  onSelectEmail: (emailId: string) => void;
  onSelectEvent: (eventId: string) => void;
}

interface RemoteResults {
  items: CommandItem[];
  loading: boolean;
}

const DEBOUNCE_MS = 250;

function useDebounced(value: string, delay: number): string {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const handle = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(handle);
  }, [value, delay]);

  return debounced;
}

export function CommandPalette(props: CommandPaletteProps) {
  if (!props.open) {
    return null;
  }

  return <CommandPaletteDialog {...props} />;
}

function CommandPaletteDialog({
  onClose,
  staticItems,
  gmailConnected,
  calendarConnected,
  onSelectEmail,
  onSelectEvent,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [remote, setRemote] = useState<RemoteResults>({
    items: [],
    loading: false,
  });

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const debouncedQuery = useDebounced(query, DEBOUNCE_MS);
  const requestId = useRef(0);

  useEffect(() => {
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();
    return () => {
      previousFocusRef.current?.focus?.();
    };
  }, []);

  useEffect(() => {
    const trimmed = debouncedQuery.trim();
    const id = ++requestId.current;
    let cancelled = false;

    if (trimmed.length < 2 || (!gmailConnected && !calendarConnected)) {
      queueMicrotask(() => {
        if (!cancelled && id === requestId.current) {
          setRemote({ items: [], loading: false });
        }
      });
      return () => {
        cancelled = true;
      };
    }

    queueMicrotask(() => {
      if (!cancelled && id === requestId.current) {
        setRemote((prev) => ({ ...prev, loading: true }));
      }
    });

    Promise.allSettled([
      gmailConnected ? searchEmails(trimmed) : Promise.resolve(null),
      calendarConnected ? searchEvents(trimmed) : Promise.resolve(null),
    ]).then(([emailRes, eventRes]) => {
      if (cancelled || id !== requestId.current) {
        return;
      }

      const items: CommandItem[] = [];

      if (emailRes.status === "fulfilled" && emailRes.value) {
        for (const email of emailRes.value.emails.slice(0, 5)) {
          items.push({
            id: `email-${email.id}`,
            label: email.subject || "(no subject)",
            hint: email.from,
            group: "Emails",
            icon: Mail,
            onSelect: () => onSelectEmail(email.id),
          });
        }
      }

      if (eventRes.status === "fulfilled" && eventRes.value) {
        for (const event of eventRes.value.events.slice(0, 5)) {
          items.push({
            id: `event-${event.id}`,
            label: event.title,
            hint: new Date(event.startTime).toLocaleString(),
            group: "Events",
            icon: Calendar,
            onSelect: () => onSelectEvent(event.id),
          });
        }
      }

      setRemote({ items, loading: false });
    });

    return () => {
      cancelled = true;
    };
  }, [
    debouncedQuery,
    gmailConnected,
    calendarConnected,
    onSelectEmail,
    onSelectEvent,
  ]);

  const filteredStatic = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (trimmed.length === 0) {
      return staticItems;
    }
    return staticItems.filter((item) =>
      `${item.label} ${item.hint ?? ""} ${item.keywords ?? ""} ${item.group}`
        .toLowerCase()
        .includes(trimmed)
    );
  }, [query, staticItems]);

  const allItems = useMemo(
    () => [...filteredStatic, ...remote.items],
    [filteredStatic, remote.items]
  );

  const safeActiveIndex =
    allItems.length === 0 ? 0 : Math.min(activeIndex, allItems.length - 1);

  const runSelection = useCallback(
    (item: CommandItem | undefined) => {
      if (!item) return;
      onClose();
      item.onSelect();
    },
    [onClose]
  );

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveIndex((prev) =>
          allItems.length === 0 ? 0 : (prev + 1) % allItems.length
        );
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveIndex((prev) =>
          allItems.length === 0
            ? 0
            : (prev - 1 + allItems.length) % allItems.length
        );
      } else if (event.key === "Enter") {
        event.preventDefault();
        runSelection(allItems[safeActiveIndex]);
      } else if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    },
    [allItems, safeActiveIndex, runSelection, onClose]
  );

  useEffect(() => {
    const node = listRef.current?.querySelector(
      `[data-index="${safeActiveIndex}"]`
    );
    node?.scrollIntoView({ block: "nearest" });
  }, [safeActiveIndex]);

  let runningIndex = -1;
  const groups = new Map<string, { item: CommandItem; index: number }[]>();
  for (const item of allItems) {
    runningIndex += 1;
    const bucket = groups.get(item.group) ?? [];
    bucket.push({ item, index: runningIndex });
    groups.set(item.group, bucket);
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center bg-black/70 p-4 pt-[12vh] backdrop-blur-xs"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-border bg-popover shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-border px-4">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />

          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search emails, events, pages, actions..."
            aria-label="Search command palette"
            className="h-12 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-subtle-foreground"
          />

          {remote.loading && (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" />
          )}
        </div>

        <div ref={listRef} className="max-h-[50vh] overflow-y-auto p-2">
          {allItems.length === 0 ? (
            <div className="px-3 py-10 text-center text-sm text-muted-foreground">
              {query.trim().length > 0
                ? "No matching pages, actions, emails, or events."
                : "Type to search."}
            </div>
          ) : (
            Array.from(groups.entries()).map(([group, entries]) => (
              <div key={group} className="mb-2">
                <p className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {group}
                </p>

                {entries.map(({ item, index }) => {
                  const Icon = item.icon;
                  const active = index === safeActiveIndex;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-index={index}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => runSelection(item)}
                      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        active
                          ? "bg-emerald-500/12 text-foreground"
                          : "text-foreground/90 hover:bg-muted/60"
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          active ? "text-emerald-300" : "text-muted-foreground"
                        }`}
                        aria-hidden="true"
                      />

                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {item.label}
                        </span>
                        {item.hint && (
                          <span className="block truncate text-xs text-muted-foreground">
                            {item.hint}
                          </span>
                        )}
                      </span>

                      {active && (
                        <CornerDownLeft
                          className="h-3.5 w-3.5 shrink-0 text-emerald-300"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-border px-4 py-2.5 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <kbd className="rounded border border-border bg-muted/60 px-1.5 py-0.5 font-mono">
                ↑
              </kbd>
              <kbd className="rounded border border-border bg-muted/60 px-1.5 py-0.5 font-mono">
                ↓
              </kbd>
              navigate
            </span>
            <span className="flex items-center gap-1">
              <kbd className="rounded border border-border bg-muted/60 px-1.5 py-0.5 font-mono">
                ↵
              </kbd>
              select
            </span>
            <span className="hidden items-center gap-1 sm:flex">
              <kbd className="rounded border border-border bg-muted/60 px-1.5 py-0.5 font-mono">
                C
              </kbd>
              compose
            </span>
            <span className="hidden items-center gap-1 sm:flex">
              <kbd className="rounded border border-border bg-muted/60 px-1.5 py-0.5 font-mono">
                M
              </kbd>
              meeting
            </span>
          </span>

          <span className="flex items-center gap-1">
            <kbd className="rounded border border-border bg-muted/60 px-1.5 py-0.5 font-mono">
              esc
            </kbd>
            close
          </span>
        </div>
      </div>
    </div>
  );
}
