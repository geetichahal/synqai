import type { Metadata } from "next";
import { VaultGate } from "@/components/auth/VaultGate";
import { MemoryView } from "@/components/memory/MemoryView";

export const metadata: Metadata = { title: "Memory · SynqAI" };

export default function MemoryPage() {
  return (
    <VaultGate>
      <MemoryView />
    </VaultGate>
  );
}
