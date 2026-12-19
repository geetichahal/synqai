import type { Metadata } from "next";
import { Suspense } from "react";
import { ForgotPasswordView } from "@/components/auth/AuthViews";

export const metadata: Metadata = { title: "Reset password · SynqAI" };

export default function Page() {
  return (
    <Suspense>
      <ForgotPasswordView />
    </Suspense>
  );
}
