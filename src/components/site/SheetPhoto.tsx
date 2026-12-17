"use client";

import { asset } from "@/lib/asset";

/**
 * The photograph under a sheet's title block, loaded eagerly at high priority
 * because it is the page's LCP element (ship audit F7).
 *
 * It is a client component on purpose. Rendered by a server component, an
 * <img fetchPriority="high"> becomes a preload hint inside the page's RSC
 * payload, and React acts on that hint whenever the payload arrives, including
 * when another page prefetches a link to this one. That made the home page
 * download 268 KiB and /questions/ 701 KiB of photographs they never show
 * (measured 3 Dec 2026). From a client component the hint only goes into this
 * page's own HTML.
 */
export function SheetPhoto({ src, alt, width, height }: { src: string; alt: string; width: number; height: number }) {
  return <img src={asset(src)} alt={alt} width={width} height={height} loading="eager" fetchPriority="high" decoding="async" />;
}
