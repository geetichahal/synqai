"use client";
/** Starts the installable-app pieces and the crash reporter once, from the root layout. Renders nothing. */
import { useEffect } from "react";
import { listenForInstallPrompt, registerServiceWorker } from "@/lib/client/pwa";
import { listenForErrors } from "@/lib/client/report-error";

export function PwaSetup() {
  useEffect(() => {
    listenForErrors();
    listenForInstallPrompt();
    registerServiceWorker();
  }, []);
  return null;
}
