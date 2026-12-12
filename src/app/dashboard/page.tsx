import type { Metadata } from "next";
import { VaultGate } from "@/components/auth/VaultGate";
import { DashboardView } from "@/components/dashboard/DashboardView";

export const metadata: Metadata = { title: "Quota · SynqAI" };

export default function DashboardPage() {
  return (
    <VaultGate>
      <DashboardView />
    </VaultGate>
  );
}
