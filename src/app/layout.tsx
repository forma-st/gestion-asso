import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Figtree, Outfit } from "next/font/google";
import { THEME_SCRIPT } from "@/components/ThemeSwitch";
import { getAsso } from "@/lib/association";

const figtree = Figtree({ subsets: ["latin"], variable: "--font-figtree", display: "swap" });
const outfit = Outfit({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-outfit", display: "swap" });

export async function generateMetadata(): Promise<Metadata> {
  const a = await getAsso().catch(() => null);
  const name = a?.name ?? "Association";
  return { title: { default: name, template: `%s · ${name}` }, description: a?.tagline, manifest: "/manifest.webmanifest" };
}

export const viewport: Viewport = {
  width: "device-width", initialScale: 1,
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f3f6fb" }, { media: "(prefers-color-scheme: dark)", color: "#0a101c" }],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" data-theme="system" className={`${figtree.variable} ${outfit.variable}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} /></head>
      <body>{children}</body>
    </html>
  );
}
