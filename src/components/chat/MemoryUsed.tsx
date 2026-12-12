import Link from "next/link";
import type { MemoryUse } from "@/lib/memory/memory";

/** "Memory: 2 notes · 8 earlier messages summarised", linking to the Memory page. */
export function MemoryUsed({ memory }: { memory: MemoryUse }) {
  const parts = [
    memory.notes > 0 && `${memory.notes} ${memory.notes === 1 ? "note" : "notes"}`,
    memory.summarized > 0 && `${memory.summarized} earlier messages summarised`,
  ].filter(Boolean);
  if (parts.length === 0) return null;
  return (
    <Link href="/memory" className="hover:text-text hover:underline" title="What the model was told from memory">
      Memory: {parts.join(" · ")}
    </Link>
  );
}
