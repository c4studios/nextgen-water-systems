"use client";

import { ErrorSheet } from "@/components/site/ErrorSheet";

/**
 * A page that throws while rendering. The root layout (nav, footer, phone bar)
 * is still standing here, so this only replaces the page itself.
 *
 * "Try again" calls retry(), which Next 16 documents as the way to recover: it
 * fetches the page again and re-renders it. reset() only clears the error and
 * re-renders what is already loaded, so it is the fallback.
 */
export default function Error({ error, retry, reset }: { error: unknown; retry?: () => void; reset: () => void }) {
  return <ErrorSheet error={error} tryAgain={retry ?? reset} />;
}
