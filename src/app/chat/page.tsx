import type { Metadata } from "next";
import { VaultGate } from "@/components/auth/VaultGate";
import { ChatApp } from "@/components/chat/ChatApp";

export const metadata: Metadata = { title: "Chat · SynqAI" };

export default function ChatPage() {
  return (
    <VaultGate>
      <ChatApp />
    </VaultGate>
  );
}
