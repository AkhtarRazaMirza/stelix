import { AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

interface MailErrorStateProps {
  title: string;
  description: string;
  onRetry?: () => void;
}

export function MailErrorState({
  title,
  description,
  onRetry,
}: MailErrorStateProps) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-6 py-12 text-center">
      <div
        role="alert"
        className="w-full max-w-sm rounded-xl border border-red-500/25 bg-red-500/[0.07] p-6"
      >
        <span className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-red-500/30 bg-red-500/15 text-red-300">
          <AlertCircle className="h-5 w-5" aria-hidden="true" />
        </span>
        <h3 className="text-base font-semibold text-red-200">{title}</h3>
        <p className="mt-1.5 text-sm text-foreground/85">{description}</p>
        {onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry} className="mt-4">
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Try again
          </Button>
        )}
      </div>
    </div>
  );
}
