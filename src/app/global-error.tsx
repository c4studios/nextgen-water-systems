"use client";

import "./globals.css";
import "./brand.css";
import "./world.css";
import "./sections.css";
import { satoshi, hanken, michroma, clash } from "./fonts";
import { ErrorSheet } from "@/components/site/ErrorSheet";

/**
 * The root layout itself failed, so this replaces the whole document: it has
 * to bring its own html, body, styles and fonts. The nav and footer are left
 * out on purpose, since either could be what broke. Error boundaries are
 * client components and cannot export metadata, so the title is a React
 * element, which React places in the head. The robots tag is written here
 * for the same reason: after a crash in the layout the head has none left
 * (seen in the review of 3 Dec 2026).
 */
export default function GlobalError({ error, retry, reset }: { error: unknown; retry?: () => void; reset: () => void }) {
  return (
    <html lang="en-AU" className={`${satoshi.variable} ${hanken.variable} ${michroma.variable} ${clash.variable}`}>
      <body>
        <title>Something went wrong | Next Gen Water Systems</title>
        <meta name="robots" content="noindex, nofollow" />
        <ErrorSheet error={error} tryAgain={retry ?? reset} />
      </body>
    </html>
  );
}
