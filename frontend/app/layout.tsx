import type { Metadata } from "next";
import { Big_Shoulders, Instrument_Sans, Geist_Mono } from "next/font/google";
import "./globals.css";
import SiteHeader from "./components/SiteHeader";
import AppShell from "./components/AppShell";

const display = Big_Shoulders({
  variable: "--font-bignum",
  subsets: ["latin"],
  weight: ["600", "700", "800", "900"],
});

const body = Instrument_Sans({
  variable: "--font-body",
  subsets: ["latin"],
});

const mono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "FormulAI — F1 podium forecasts, scored in public",
  description:
    "Calibrated podium probabilities for every 2026 Formula 1 race, with the full prediction-versus-result record.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${display.variable} ${body.variable} ${mono.variable} antialiased bg-ink-1 text-fg`}
        suppressHydrationWarning
      >
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50
                     focus:bg-accent focus:text-white focus:px-3 focus:py-2 focus:rounded"
        >
          Skip to content
        </a>
        <div className="h-screen flex flex-col">
          <SiteHeader />
          <AppShell>{children}</AppShell>
        </div>
      </body>
    </html>
  );
}
