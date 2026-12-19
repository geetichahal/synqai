import type { Metadata } from "next";
import { Suspense } from "react";
import { SignupView } from "@/components/auth/AuthViews";

export const metadata: Metadata = { title: "Sign up · SynqAI" };

export default function Page() {
  return (
    <Suspense>
      <SignupView />
    </Suspense>
  );
}
