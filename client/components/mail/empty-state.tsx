import type { ReactNode } from "react";
import { Mail } from "lucide-react";

interface MailEmptyStateProps {
  title: string;
  description: string;
  children?: ReactNode;
}

export function MailEmptyState({
  title,
  description,
  children,
}: MailEmptyStateProps) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-6 py-12 text-center">
      <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-muted/60 text-muted-foreground">
        <Mail className="h-5 w-5" aria-hidden="true" />
      </span>
      <h3 className="text-base font-semibold text-foreground">{title}</h3>
      <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">
        {description}
      </p>
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}
