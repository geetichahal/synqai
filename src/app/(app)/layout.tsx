import { AppShell } from "@/components/shell/AppShell";

/** Every signed-in page shares the app shell (sidebar, account, sign-in check). */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return <AppShell>{children}</AppShell>;
}
