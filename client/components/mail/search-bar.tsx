"use client";

import { useEffect, useRef, useState } from "react";
import { Search, Loader2, X } from "lucide-react";
import { Input } from "@/components/ui/input";

interface SearchBarProps {
  onSearch: (query: string) => void;
  onClear: () => void;
  searching: boolean;
}

const DEBOUNCE_MS = 350;

export function SearchBar({ onSearch, onClear, searching }: SearchBarProps) {
  const [value, setValue] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) {
        clearTimeout(timer.current);
      }
    };
  }, []);

  function handleChange(next: string) {
    setValue(next);

    if (timer.current) {
      clearTimeout(timer.current);
    }

    const trimmed = next.trim();

    if (trimmed.length === 0) {
      onClear();
      return;
    }

    timer.current = setTimeout(() => {
      onSearch(trimmed);
    }, DEBOUNCE_MS);
  }

  function handleClear() {
    if (timer.current) {
      clearTimeout(timer.current);
    }
    setValue("");
    onClear();
  }

  return (
    <div className="relative">
      <Search
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />

      <Input
        value={value}
        onChange={(event) => handleChange(event.target.value)}
        placeholder="Search mail by sender, subject, or keyword..."
        aria-label="Search mail"
        className="h-10 rounded-xl bg-card pl-10 pr-10"
      />

      <div className="absolute right-3 top-1/2 -translate-y-1/2">
        {searching ? (
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
        ) : (
          value.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              className="rounded text-muted-foreground transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )
        )}
      </div>
    </div>
  );
}
