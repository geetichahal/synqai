import type { Metadata } from "next";
import { SignupView } from "@/components/auth/AuthViews";

export const metadata: Metadata = { title: "Sign up · SynqAI" };

export default function SignupPage() {
  return <SignupView />;
}
