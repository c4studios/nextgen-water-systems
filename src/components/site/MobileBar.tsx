"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { CONTACT } from "@/content/plates";
import { isHomePath } from "@/content/site";
import { MENU_EVENT } from "@/components/Nav";

/**
 * THE PHONE'S ACTION BAR.
 *
 * On a phone the two things a visitor might want are always a thumb away: call
 * the installer, or book the free test. It stays out of the way at the top of
 * the page and once the booking form itself is on screen. Through the journey
 * it stays: the caption cards sit above it (world.css).
 */
export function MobileBar() {
  const pathname = usePathname();
  const [on, setOn] = useState(false);
  // the phone menu is open over the page: the bar stays visible but is out of
  // reach, like the rest of the page behind the menu (Nav.tsx)
  const [menuOpen, setMenuOpen] = useState(false);
  const home = isHomePath(pathname);
  const bookHref = home ? "#book" : "/water-test/";

  useEffect(() => {
    const onMenu = (e: Event) => setMenuOpen(!!(e as CustomEvent<boolean>).detail);
    window.addEventListener(MENU_EVENT, onMenu);
    return () => window.removeEventListener(MENU_EVENT, onMenu);
  }, []);

  useEffect(() => {
    let raf = 0;
    const frame = () => {
      raf = 0;
      const vh = window.innerHeight;
      const book = document.getElementById("book");
      const bookIn = book ? book.getBoundingClientRect().top < vh * 0.9 && book.getBoundingClientRect().bottom > 0 : false;
      const form = document.querySelector(".tform");
      const formIn = form ? form.getBoundingClientRect().top < vh && form.getBoundingClientRect().bottom > 0 : false;
      // The test is the primary action, so the bar carries it from the first
      // screen (a phone's nav has no book action of its own). It steps down
      // while a page's own booking pill is on screen, counted once at least
      // half of it shows: one blue pill per screen, and a sliver of a pill
      // entering at the foot does not count as there.
      let pillIn = false;
      for (const el of document.querySelectorAll("main .lm, main .doc-btn")) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const shown = Math.min(r.bottom, vh) - Math.max(r.top, 0);
        if (shown >= r.height * 0.5) {
          pillIn = true;
          break;
        }
      }
      setOn(!bookIn && !formIn && !pillIn);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };
    frame();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [pathname]);

  // A labelled nav, so the bar sits in a landmark like everything else on the
  // page (ship audit F15: axe "region" at 375 and 768).
  return (
    <nav className={`mbar${on ? " is-on" : ""}`} aria-label="Call or book" inert={!on || menuOpen}>
      <a className="mbar-call" href={`tel:${CONTACT.phone.replace(/\s/g, "")}`}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5.5 3.5h3l1.6 4.4-2.2 1.4a11 11 0 0 0 6.8 6.8l1.4-2.2 4.4 1.6v3a2 2 0 0 1-2.2 2A17.5 17.5 0 0 1 3.5 5.7a2 2 0 0 1 2-2.2Z" />
        </svg>
        Call
      </a>
      <a className="mbar-book" href={bookHref}>
        Book a free water test
      </a>
    </nav>
  );
}
