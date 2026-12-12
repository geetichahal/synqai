"use client";
/** Starts the installable-app pieces once, from the root layout. Renders nothing. */
import { useEffect } from "react";
import { listenForInstallPrompt, registerServiceWorker } from "@/lib/client/pwa";

export function PwaSetup() {
  useEffect(() => {
    listenForInstallPrompt();
    registerServiceWorker();
  }, []);
  return null;
}
