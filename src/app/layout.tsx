import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { IBM_Plex_Mono, Inter } from "next/font/google";
import { NeonAuthUIProvider } from "@neondatabase/auth/react";
import { PaletteProvider } from "@/components/brand/palette-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { authClient } from "@/lib/auth-client";
import { isDevAuthBypass } from "@/lib/dev-bypass";
import { DEFAULT_PALETTE, PALETTE_INIT_SCRIPT } from "@/lib/palette";
import "@neondatabase/auth/ui/css";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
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
  appleWebApp: {
    capable: true,
    title: "ProfitLens",
    statusBarStyle: "black-translucent",
  },
  icons: {
    apple: "/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#1F7A63",
};

type NeonAuthUIProviderProps = React.ComponentProps<typeof NeonAuthUIProvider>;

const isDevBypass = isDevAuthBypass();

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const inner = (
    <PaletteProvider>
      <TooltipProvider delayDuration={300}>
        {children}
      </TooltipProvider>
    </PaletteProvider>
  );

  return (
    <html lang="en" suppressHydrationWarning data-palette={DEFAULT_PALETTE}>
      <body
        className={`${inter.variable} ${plexMono.variable} antialiased`}
      >
        <Script id="profitlens-palette-init" strategy="beforeInteractive">
          {PALETTE_INIT_SCRIPT}
        </Script>
        {isDevBypass ? (
          inner
        ) : (
          <NeonAuthUIProvider
            authClient={
              authClient as unknown as NeonAuthUIProviderProps["authClient"]
            }
            social={{ providers: ["google"] }}
            redirectTo="/admin/ingredients"
          >
            {inner}
          </NeonAuthUIProvider>
        )}
      </body>
    </html>
  );
}
