import type { Metadata } from "next";
import { VaultGate } from "@/components/auth/VaultGate";
import { LeaderboardView } from "@/components/leaderboard/LeaderboardView";

export const metadata: Metadata = { title: "Leaderboard · SynqAI" };

export default function LeaderboardPage() {
  return (
    <VaultGate>
      <LeaderboardView />
    </VaultGate>
  );
}
