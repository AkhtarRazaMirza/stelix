"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface IntegrationCardProps {
  id: string;
  title: string;
  description: string;
  connected: boolean;
  reconnectRequired?: boolean;
  loading?: boolean;
  onConnect: (id: string, provider: string) => void;
  onDisconnect: (id: string, provider: string) => void;
}

export function IntegrationCard({
  id,
  title,
  description,
  connected,
  reconnectRequired = false,
  loading,
  onConnect,
  onDisconnect,
}: IntegrationCardProps) {
  const [confirmingDisconnect, setConfirmingDisconnect] = useState(false);

  return (
    <div className="rounded-xl border border-border bg-surface-recessed p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h4 className="font-semibold text-foreground">{title}</h4>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>

        <Badge
          variant={
            reconnectRequired
              ? "warning"
              : connected
                ? "success"
                : "secondary"
          }
        >
          {reconnectRequired
            ? "Reconnect Required"
            : connected
              ? "Connected"
              : "Not Connected"}
        </Badge>
      </div>

      {reconnectRequired && (
        <p className="mt-2.5 text-xs text-amber-300">
          Authorization expired or was revoked. Reconnect {title} to resume
          syncing.
        </p>
      )}

      {(connected || reconnectRequired) && confirmingDisconnect ? (
        <div className="mt-4 space-y-3 rounded-lg border border-red-500/25 bg-red-500/[0.06] p-3">
          <p className="text-sm text-foreground/90">
            Disconnect {title}? Stelix will lose access until you reconnect.
          </p>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setConfirmingDisconnect(false)}
              disabled={loading}
            >
              Cancel
            </Button>

            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => onDisconnect(id, title)}
              disabled={loading}
            >
              {loading ? "Please wait..." : "Confirm Disconnect"}
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          {reconnectRequired ? (
            <>
              <Button
                type="button"
                size="sm"
                variant="default"
                onClick={() => onConnect(id, title)}
                disabled={loading}
              >
                {loading ? "Please wait..." : "Reconnect"}
              </Button>
              {id && (
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  onClick={() => setConfirmingDisconnect(true)}
                  disabled={loading}
                >
                  Disconnect
                </Button>
              )}
            </>
          ) : (
            <Button
              type="button"
              size="sm"
              variant={connected ? "destructive" : "default"}
              onClick={() =>
                connected
                  ? setConfirmingDisconnect(true)
                  : onConnect(id, title)
              }
              disabled={loading}
            >
              {loading
                ? "Please wait..."
                : connected
                  ? "Disconnect"
                  : "Connect"}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
