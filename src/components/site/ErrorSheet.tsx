"use client";

import { useEffect } from "react";
import { Sheet } from "@/components/site/Sheet";
import { CONTACT } from "@/content/plates";
import { BASE_PATH } from "@/lib/asset";

/**
 * What a visitor sees when a page throws (app/error.tsx, and app/global-error.tsx
 * when the layout itself fails). Before this, Next's bare default screen showed
 * with no way forward (ship audit F9, 3 Dec 2026).
 *
 * The same interior sheet as every other page, with one heading, one sentence
 * and three ways on: try again, call, or go home. The home link is a plain
 * anchor so it reloads the page from scratch, which is what you want after
 * something has broken.
 */
export function ErrorSheet({ error, tryAgain }: { error: unknown; tryAgain: () => void }) {
  useEffect(() => {
    // the browser console is the only record without an error tracker
    console.error(error);
  }, [error]);

  const tel = CONTACT.phone.replace(/\s/g, "");
  return (
    <Sheet
      sheet=""
      kicker="Something went wrong"
      title="Something went wrong on this page."
      lead="Try again, and if it still won’t load, call us and we’ll book your free water test over the phone."
      cta={false}
    >
      <div className="doc-cta-actions">
        <button type="button" className="doc-btn" onClick={() => tryAgain()}>
          Try again
        </button>
        <a className="doc-call" href={`tel:${tel}`}>
          or call {CONTACT.phone}
        </a>
        <a className="doc-call" href={`${BASE_PATH}/`}>
          Go to the home page
        </a>
      </div>
    </Sheet>
  );
}
