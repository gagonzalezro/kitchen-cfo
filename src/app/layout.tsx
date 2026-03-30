import type { Metadata } from "next";
import Script from "next/script";
import { IBM_Plex_Mono, Manrope } from "next/font/google";
import { NeonAuthUIProvider } from "@neondatabase/auth/react";
import { PaletteProvider } from "@/components/brand/palette-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { authClient } from "@/lib/auth-client";
import { DEFAULT_PALETTE, PALETTE_INIT_SCRIPT } from "@/lib/palette";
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

type NeonAuthUIProviderProps = React.ComponentProps<typeof NeonAuthUIProvider>;

const isDevBypass = process.env.DEV_AUTH_BYPASS === "true";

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
        className={`${manrope.variable} ${plexMono.variable} antialiased`}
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
