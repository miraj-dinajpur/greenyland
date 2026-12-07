import type { MetadataRoute } from "next";
import { BRAND_CONFIG } from "@greennest/shared";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${BRAND_CONFIG.name} — Plant & Nursery Store Bangladesh`,
    short_name: BRAND_CONFIG.name,
    description: BRAND_CONFIG.tagline,
    start_url: "/",
    display: "standalone",
    background_color: "#faf8f3",
    theme_color: "#1e4620",
  };
}
