import type { MetadataRoute } from "next";
import { GUIDES } from "@/components/site/guides";

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://easalpha.com").replace(/\/$/, "");

/** The date the core pages' copy last changed. A build-time "now" on every entry tells Google nothing changed when it
 *  says everything did, so it stops trusting lastModified; bump this when the homepage, features or pricing copy changes. */
const SITE_UPDATED = "2026-12-05";

export default function sitemap(): MetadataRoute.Sitemap {
  const pages: { path: string; priority: number; changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"]; updated?: string }[] = [
    { path: "/", priority: 1, changeFrequency: "weekly" },
    { path: "/features", priority: 0.9, changeFrequency: "monthly" },
    { path: "/pricing", priority: 0.9, changeFrequency: "monthly" },
    { path: "/signup", priority: 0.8, changeFrequency: "yearly" },
    { path: "/contact", priority: 0.6, changeFrequency: "yearly" },
    { path: "/download", priority: 0.7, changeFrequency: "monthly" },
    { path: "/guides", priority: 0.7, changeFrequency: "monthly" },
    ...GUIDES.map((g) => ({ path: `/${g.slug}`, priority: 0.8, changeFrequency: "monthly" as const, updated: g.updated })),
    { path: "/privacy", priority: 0.3, changeFrequency: "yearly" },
    { path: "/terms", priority: 0.3, changeFrequency: "yearly" },
  ];
  return pages.map((p) => ({ url: `${SITE_URL}${p.path}`, lastModified: new Date(p.updated ?? SITE_UPDATED), changeFrequency: p.changeFrequency, priority: p.priority }));
}
