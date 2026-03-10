import type { Metadata } from "next";
import { IBM_Plex_Mono, Manrope } from "next/font/google";
import { NeonAuthUIProvider } from "@neondatabase/auth/react";
import { authClient } from "@/lib/auth-client";
import "@neondatabase/auth/ui/css";
import "./globals.css";

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: "ProfitLens",
  description: "Find where your kitchen is losing money.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${manrope.variable} ${plexMono.variable} antialiased`}
        suppressHydrationWarning
      >
        {/* authClient cast: internal type mismatch in @neondatabase/auth@beta */}
        <NeonAuthUIProvider
          authClient={authClient as any}
          social={{ providers: ["google"] }}
          redirectTo="/admin/ingredients"
        >
          {children}
        </NeonAuthUIProvider>
      </body>
    </html>
  );
}
