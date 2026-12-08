"use client";

import { useState } from "react";
import { Search } from "lucide-react";

import { Email } from "@/types/email";
import { EmailItem } from "./email-item";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";

interface EmailListProps {
  emails: Email[];
}

export function EmailList({ emails }: EmailListProps) {
  const [search, setSearch] = useState("");

  const filteredEmails = emails.filter(
    (email) =>
      email.subject.toLowerCase().includes(search.toLowerCase()) ||
      email.from.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          type="text"
          placeholder="Search emails..."
          aria-label="Search inbox emails"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-10 rounded-xl bg-card pl-10"
        />
      </div>

      {filteredEmails.length === 0 ? (
        <EmptyState
          title="No matching emails"
          description="Try a different sender name or subject keyword."
        />
      ) : (
        <div className="space-y-2.5">
          {filteredEmails.map((email) => (
            <EmailItem key={email.id} email={email} />
          ))}
        </div>
      )}
    </div>
  );
}
