import type { MetadataRoute } from "next";
import { getAsso } from "@/lib/association";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const a = await getAsso();
  return {
    name: a.name, short_name: a.shortName || a.name.slice(0, 12), start_url: "/espace", display: "standalone",
    background_color: "#ffffff", theme_color: a.siteColor,
    icons: [{ src: "/api/logo?mark", sizes: "any", type: "image/svg+xml" }, { src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
    shortcuts: [{ name: "Pointer les présences", url: "/pointage" }, { name: "Mon espace", url: "/espace" }],
  };
}
