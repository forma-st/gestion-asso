import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Source_Sans_3, Source_Serif_4 } from "next/font/google";
import { THEME_SCRIPT } from "@/components/ThemeSwitch";
import { getAsso } from "@/lib/association";

// Texte : Source Sans 3, humaniste et très lisible (zéro non barré, chiffres alignés dans les tableaux) ;
// titres : Source Serif 4, de la même famille, pour un ton chaleureux sans effet « tableau de bord ».
const body = Source_Sans_3({ subsets: ["latin"], variable: "--font-body", display: "swap" });
const display = Source_Serif_4({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-display-face", display: "swap" });

export async function generateMetadata(): Promise<Metadata> {
  const a = await getAsso().catch(() => null);
  const name = a?.name ?? "Association";
  return { title: { default: name, template: `%s, ${name}` }, description: a?.tagline, manifest: "/manifest.webmanifest" };
}

export const viewport: Viewport = {
  width: "device-width", initialScale: 1,
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#edf0ea" }, { media: "(prefers-color-scheme: dark)", color: "#111714" }],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" data-theme="system" className={`${body.variable} ${display.variable}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} /></head>
      <body>{children}</body>
    </html>
  );
}
