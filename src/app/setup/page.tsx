import type { Metadata } from "next";
import { VaultGate } from "@/components/auth/VaultGate";
import { SetupView } from "@/components/setup/SetupView";

export const metadata: Metadata = { title: "Setup · SynqAI" };

export default function SetupPage() {
  return (
    <VaultGate>
      <SetupView />
    </VaultGate>
  );
}
