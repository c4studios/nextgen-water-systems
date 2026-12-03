import type { MetadataRoute } from "next";
import { SITE_ORIGIN } from "@/lib/jsonld";
import { ROUTES } from "@/content/site";
import { ARTICLES } from "@/content/articles";

/**
 * /sitemap.xml. Trailing slashes match `trailingSlash: true` — a sitemap
 * listing /x while the site serves /x/ makes every entry look like a redirect.
 *
 * Generated from src/content/site.ts (which also builds the nav and the
 * footer) and src/content/articles.ts, so a page cannot be added without
 * turning up here. The hero-option previews (/preview/…) are deliberately
 * absent: they are noindex review copies of the home page.
 */
// Built once, as Next 14 did by default. From Next 15 a static export (the GitHub Pages
// build) refuses this route unless it says so.
export const dynamic = "force-static";

// No lastmod (ship audit F23). It was stamped with the build time on every
// page, so every deploy claimed every page had changed. Google ignores a
// lastmod it cannot trust, so none is better than a wrong one.
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE_ORIGIN}/`, changeFrequency: "monthly", priority: 1 },
    ...ROUTES.map((r) => ({
      url: `${SITE_ORIGIN}${r.href}`,
      changeFrequency: "monthly" as const,
      priority: r.href === "/water-test/" ? 0.9 : 0.7,
    })),
    ...ARTICLES.map((a) => ({
      url: `${SITE_ORIGIN}${a.href}`,
      changeFrequency: "yearly" as const,
      priority: 0.6,
    })),
    // not in ROUTES, which also builds the nav: it is linked from the footer
    // line and under the booking form instead
    { url: `${SITE_ORIGIN}/privacy/`, changeFrequency: "yearly", priority: 0.3 },
  ];
}
