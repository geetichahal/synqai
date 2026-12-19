import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginView } from "@/components/auth/AuthViews";

export const metadata: Metadata = { title: "Log in · SynqAI" };

export default function Page() {
  return (
    <Suspense>
      <LoginView />
    </Suspense>
  );
}
