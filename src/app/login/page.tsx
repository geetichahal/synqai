import type { Metadata } from "next";
import { LoginView } from "@/components/auth/AuthViews";

export const metadata: Metadata = { title: "Log in · SynqAI" };

export default function LoginPage() {
  return <LoginView />;
}
