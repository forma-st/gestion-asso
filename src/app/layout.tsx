import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Atkinson_Hyperlegible_Next, Bricolage_Grotesque } from "next/font/google";
import { THEME_SCRIPT } from "@/components/ThemeSwitch";
import { getAsso } from "@/lib/association";

// Texte : Atkinson Hyperlegible (lisibilité, y compris pour les adhérents et bénévoles âgés) ; titres : Bricolage Grotesque.
const body = Atkinson_Hyperlegible_Next({ subsets: ["latin"], variable: "--font-body", display: "swap" });
const display = Bricolage_Grotesque({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-display-face", display: "swap" });

export async function generateMetadata(): Promise<Metadata> {
  const a = await getAsso().catch(() => null);
  const name = a?.name ?? "Association";
  return { title: { default: name, template: `%s · ${name}` }, description: a?.tagline, manifest: "/manifest.webmanifest" };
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
