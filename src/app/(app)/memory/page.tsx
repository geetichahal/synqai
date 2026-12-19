import type { Metadata } from "next";
import { MemoryView } from "@/components/memory/MemoryView";

export const metadata: Metadata = { title: "Memory · SynqAI" };

export default function MemoryPage() {
  return (
    <MemoryView />
  );
}
