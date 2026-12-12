import type { Metadata } from "next";
import { VaultGate } from "@/components/auth/VaultGate";
import { SettingsView } from "@/components/settings/SettingsView";

export const metadata: Metadata = { title: "Settings · SynqAI" };

export default function SettingsPage() {
  return (
    <VaultGate>
      <SettingsView />
    </VaultGate>
  );
}
