import type { Metadata } from "next";
import { SettingsView } from "@/components/settings/SettingsView";

export const metadata: Metadata = { title: "Settings · SynqAI" };

export default function SettingsPage() {
  return (
    <SettingsView />
  );
}
