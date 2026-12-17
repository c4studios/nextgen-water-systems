import type { MetadataRoute } from "next";

/**
 * /manifest.webmanifest: the name and icons a phone uses when someone saves
 * the site to their home screen (ship audit F19). It is not an app, so the
 * display mode stays "browser".
 *
 * The paths carry the GitHub Pages basePath when that target builds, since a
 * manifest's URLs are not rewritten for it. Colours are the page ground from
 * layout.tsx's themeColor.
 */
export const dynamic = "force-static";

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Next Gen Water Systems",
    short_name: "Next Gen",
    description: "Whole-home water filtration for Perth. Book a free in-home water test.",
    start_url: `${base}/`,
    scope: `${base}/`,
    display: "browser",
    background_color: "#eef0f1",
    theme_color: "#eef0f1",
    icons: [
      { src: `${base}/icon.svg`, type: "image/svg+xml", sizes: "any" },
      { src: `${base}/apple-icon.png`, type: "image/png", sizes: "180x180" },
    ],
  };
}
