import type { Metadata } from "next";
import { Pixelify_Sans } from "next/font/google";
import localFont from "next/font/local";
import { MEDIEVAL } from "../components/medieval/tokens";
import "./globals.css";

// One pixel font for all UI text (OFL). next/font self-hosts it, so browsers never call Google Fonts.
// Code keeps the system monospace font (see globals.css).
const pixelify = Pixelify_Sans({ subsets: ["latin"], display: "swap", variable: "--mq-font" });
// Digits only (0-9), from JetBrains Mono (OFL, app/fonts/OFL-JetBrainsMono.txt): the pixel font draws 5 like S
// and 3 like 8, so numbers everywhere use these plain glyphs. unicode-range means letters still come from
// Pixelify; the two files are ~1 KB each.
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
      <body className={`${pixelify.variable} ${digits.variable}`} style={paletteVars}>{children}</body>
    </html>
  );
}
