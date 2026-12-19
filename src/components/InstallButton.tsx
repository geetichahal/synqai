"use client";
/** "Install app": shown only when the browser offers it. */
import { Download } from "lucide-react";
import { promptInstall, useCanInstall } from "@/lib/client/pwa";

export function InstallButton({ className = "" }: { className?: string }) {
  const canInstall = useCanInstall();
  if (!canInstall) return null;
  return (
    <button type="button" onClick={() => void promptInstall()} className={className}>
      <Download className="size-4" aria-hidden="true" />
      Install app
    </button>
  );
}
