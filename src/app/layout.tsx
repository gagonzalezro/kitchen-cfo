import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { NeonAuthUIProvider } from "@neondatabase/auth/react";
import { authClient } from "@/lib/auth-client";
import "@neondatabase/auth/ui/css";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Kitchen CFO",
  description: "Weekly food cost reports for restaurants",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`} suppressHydrationWarning>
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
