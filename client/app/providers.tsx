"use client";

import { GoogleOAuthProvider } from "@react-oauth/google";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";

export function Providers({
  children,
}: {
  children: React.ReactNode;
}) {
  const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() ?? "";

  const content = (
    <TooltipProvider delayDuration={250}>
      {children}
      <Toaster
        theme="dark"
        position="bottom-right"
        richColors
        toastOptions={{
          className:
            "!border !border-border !bg-popover !text-popover-foreground !shadow-xl",
        }}
      />
    </TooltipProvider>
  );

  if (!googleClientId) {
    return content;
  }

  return (
    <GoogleOAuthProvider clientId={googleClientId}>
      {content}
    </GoogleOAuthProvider>
  );
}
