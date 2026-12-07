import { Email } from "@/types/email";

interface EmailItemProps {
  email: Email;
}

function getSenderName(from: string) {
  const match = from.match(/^(.*?)</);
  return match ? match[1].trim().replace(/^"|"$/g, "") : from;
}

export function EmailItem({ email }: EmailItemProps) {
  return (
    <div className="rounded-xl border border-border bg-card p-4 sm:p-5 transition hover:border-emerald-500/30 hover:bg-muted/35">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-foreground/90">
            {getSenderName(email.from)}
          </p>

          <h3 className="mt-0.5 truncate font-semibold text-foreground">
            {email.subject || "(no subject)"}
          </h3>
        </div>

        <p className="shrink-0 whitespace-nowrap text-xs text-muted-foreground">
          {new Date(email.receivedAt).toLocaleDateString()}
        </p>
      </div>

      <p className="mt-2.5 line-clamp-2 text-sm text-muted-foreground">
        {email.snippet}
      </p>
    </div>
  );
}
