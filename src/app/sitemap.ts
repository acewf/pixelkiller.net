import type { MetadataRoute } from "next";
import { site } from "@/content/site";

/** Public URLs only: never /hic, /overlay or /css paths. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${site.url}/`, changeFrequency: "monthly", priority: 1 },
    ...site.career.projects.map((p) => ({
      url: `${site.url}/work/${p.slug}`,
      changeFrequency: "yearly" as const,
      priority: 0.6,
    })),
  ];
}
