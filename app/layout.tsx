import type { Metadata } from "next";
import { Nunito } from "next/font/google";
import localFont from "next/font/local";
import { MEDIEVAL } from "../components/medieval/tokens";
import "./globals.css";

// Two faces (Eric, 2026-12-30): Nunito for everything players read or press, Jersey 10 (pixel) for the logo and main
// titles only. Both OFL and self-hosted, so browsers never call Google Fonts.
// Code keeps the system monospace font (see globals.css).
const reading = Nunito({ subsets: ["latin"], display: "swap", variable: "--mq-font" });
// Jersey 10 draws small for its size; size-adjust lets titles keep the sizes the layout was built with.
const title = localFont({
  src: "./fonts/jersey-10-latin.woff2",
  weight: "400",
  display: "swap",
  variable: "--mq-title",
  adjustFontFallback: false,
  declarations: [{ prop: "size-adjust", value: "145%" }]
});
// Digits only (0-9), from JetBrains Mono (OFL, app/fonts/OFL-JetBrainsMono.txt): even-width numbers for
// replay scenes (indexes, tallies, timers) that line up in columns. ~1 KB each.
const digits = localFont({
  src: [
    { path: "./fonts/qc-digits-regular.woff2", weight: "400", style: "normal" },
    { path: "./fonts/qc-digits-bold.woff2", weight: "700", style: "normal" }
  ],
  display: "swap",
  variable: "--mq-digits",
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0030-0039" }]
});

// Palette variables (--mq-stone, --mq-gold, ...) come from the single token source.
const paletteVars = Object.fromEntries(Object.entries(MEDIEVAL).map(([name, value]) => [`--mq-${name}`, value])) as React.CSSProperties;

export const metadata: Metadata = {
  title: "Quest Coder",
  description: "RPG quest packs for learning algorithms through replayable code execution.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://quest-coder.local"),
  robots: { index: process.env.NEXT_PUBLIC_ALLOW_INDEXING === "true", follow: process.env.NEXT_PUBLIC_ALLOW_INDEXING === "true" },
  openGraph: {
    title: "Quest Coder",
    description: "Practice algorithms through quest packs, boss fights, and replayable code execution.",
    type: "website"
  }
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${reading.variable} ${title.variable} ${digits.variable}`} style={paletteVars}>{children}</body>
    </html>
  );
}
