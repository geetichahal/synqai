import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import { PwaSetup } from "@/components/PwaSetup";
import { THEME_INIT_SCRIPT } from "@/lib/client/theme";
import "./globals.css";

// Space Grotesk for headings, Inter for text, JetBrains Mono for code.
const space = Space_Grotesk({ variable: "--font-space", subsets: ["latin"] });
const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const jetbrains = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "SynqAI · Every free AI model, one chat",
  description: "Chat with every free AI model in one place. When one runs out, the next takes over.",
  applicationName: "SynqAI",
  appleWebApp: { capable: true, title: "SynqAI", statusBarStyle: "black-translucent" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The theme script sets data-theme before React loads, so React must not complain about it.
    <html
      lang="en"
      suppressHydrationWarning
      className={`${space.variable} ${inter.variable} ${jetbrains.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        {children}
        <PwaSetup />
      </body>
    </html>
  );
}
