"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { goTo } from "@/lib/providers/SmoothScroll";
import { cn } from "@/lib/cn";

/**
 * The radial menu.
 *
 * The geometry here — polarToCartesian, the donut slicePath with its large-arc
 * flag and single-item full-ring case — is taken from the supplied component,
 * because that maths is the valuable part and it is correct.
 *
 * What is NOT taken is its plumbing. The original pulls in
 * @base-ui-components/react for the context menu and motion/react for the
 * transitions, which is roughly 70kb for one menu in a project already carrying
 * three.js, react-three-fiber, GSAP and Lenis. So the open/close state, the
 * portal, the focus handling and the springs are written here against what the
 * site already has, and the wedges are styled in the site's own drafting
 * language rather than in neutral-200 Tailwind.
 *
 * Opens on right-click anywhere in the journey, on click of the nav orb, and on
 * long-press or tap on touch. Escape closes; arrow keys walk the ring.
 *
 * Keyboard and screen readers (ship audit F15, 3 Dec 2026). It is a disclosure,
 * not an ARIA menu: the trigger carries aria-expanded, and the ring holds one
 * real link per wedge in a labelled nav. The links sit over the glyphs with
 * pointer-events off, so the mouse still works the drawn wedges exactly as
 * before, while Tab and the arrow keys move through the links. Focusing a link
 * lights its wedge. Escape closes and puts focus back on the trigger, and
 * tabbing out of the ring closes it.
 */

export type RadialItem = {
  id: string;
  label: string;
  href: string;
  /** small drafting glyph, drawn in a 24-unit box */
  glyph: React.ReactNode;
};

const FULL_CIRCLE = 360;
const START_ANGLE = -90;

const degToRad = (deg: number) => (deg * Math.PI) / 180;

function polarToCartesian(radius: number, angleDeg: number) {
  const rad = degToRad(angleDeg);
  return { x: Math.cos(rad) * radius, y: Math.sin(rad) * radius };
}

function slicePath(index: number, total: number, outer: number, inner: number) {
  if (total <= 0) return "";
  if (total === 1) {
    return `M ${outer} 0 A ${outer} ${outer} 0 1 1 ${-outer} 0 A ${outer} ${outer} 0 1 1 ${outer} 0
            M ${inner} 0 A ${inner} ${inner} 0 1 0 ${-inner} 0 A ${inner} ${inner} 0 1 0 ${inner} 0`;
  }
  const per = FULL_CIRCLE / total;
  const mid = START_ANGLE + per * index;
  const half = per / 2;
  const a = polarToCartesian(outer, mid - half);
  const b = polarToCartesian(outer, mid + half);
  const c = polarToCartesian(inner, mid + half);
  const d = polarToCartesian(inner, mid - half);
  const large = per > 180 ? 1 : 0;
  return `M ${a.x} ${a.y} A ${outer} ${outer} 0 ${large} 1 ${b.x} ${b.y}
          L ${c.x} ${c.y} A ${inner} ${inner} 0 ${large} 0 ${d.x} ${d.y} Z`;
}

export function RadialMenu({
  id,
  items,
  open,
  at,
  onClose,
  trigger,
  size = 268,
  bandWidth = 56,
  outerRingWidth = 10,
  outerGap = 7,
  innerGap = 9,
}: {
  /** the id the trigger's aria-controls points at */
  id?: string;
  items: RadialItem[];
  open: boolean;
  /** viewport point the ring centres on */
  at: { x: number; y: number } | null;
  onClose: () => void;
  /** the button that opened it: focus returns here, and tabbing back to it
      does not count as leaving */
  trigger?: React.RefObject<HTMLElement | null>;
  size?: number;
  bandWidth?: number;
  outerRingWidth?: number;
  outerGap?: number;
  innerGap?: number;
}) {
  const router = useRouter();
  const [active, setActive] = useState<number | null>(null);
  const [mounted, setMounted] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const keyRefs = useRef<(HTMLAnchorElement | null)[]>([]);

  const radius = size / 2;
  const ringOuter = radius;
  const ringInner = ringOuter - outerRingWidth;
  const wedgeOuter = ringInner - outerGap;
  const wedgeInner = wedgeOuter - bandWidth;
  const glyphRing = (wedgeOuter + wedgeInner) / 2;
  const centre = Math.max(wedgeInner - innerGap, 0);
  const slice = FULL_CIRCLE / items.length;

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) {
      setActive(null);
      return;
    }
    // Arrow keys walk the links round the ring, from the trigger too. Enter
    // is the focused link's own; Space is added below on each link.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        trigger?.current?.focus({ preventScroll: true });
        return;
      }
      const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      const cur = keyRefs.current.findIndex((a) => a === document.activeElement);
      const from = cur >= 0 ? cur : step > 0 ? -1 : 0;
      keyRefs.current[(from + step + items.length) % items.length]?.focus();
    };
    // Focus leaving the trigger for anything but the ring closes it. Shift+Tab
    // from the trigger used to leave the ring and its veil open over whichever
    // link took focus (review, 3 Dec 2026). A blur to nothing (a click on a
    // wedge, another window) is left alone.
    const trig = trigger?.current ?? null;
    const onTriggerOut = (e: FocusEvent) => {
      const to = e.relatedTarget as Node | null;
      if (!to || trig?.contains(to) || rootRef.current?.contains(to)) return;
      onClose();
    };
    window.addEventListener("keydown", onKey);
    trig?.addEventListener("focusout", onTriggerOut);
    return () => {
      window.removeEventListener("keydown", onKey);
      trig?.removeEventListener("focusout", onTriggerOut);
    };
  }, [open, items, onClose, trigger]);

  if (!mounted || !open || !at) return null;

  // keep the whole ring on screen even when invoked near an edge
  const pad = radius + 12;
  const cx = Math.min(Math.max(at.x, pad), window.innerWidth - pad);
  const cy = Math.min(Math.max(at.y, pad), window.innerHeight - pad);

  // Closing with focus inside the ring hands it back to the trigger, before the
  // links unmount and drop it on the page body. When a link has already moved
  // focus to the section it went to, focus stays there.
  const close = () => {
    const inside = !!rootRef.current?.contains(document.activeElement);
    onClose();
    if (inside) trigger?.current?.focus({ preventScroll: true });
  };

  const go = (i: number) => {
    if (!goTo(items[i].href)) router.push(items[i].href);
    close();
  };

  return (
    <div
      className="rm"
      id={id}
      ref={rootRef}
      onPointerDown={(e) => {
        if (e.target === rootRef.current) close();
      }}
      onContextMenu={(e) => e.preventDefault()}
      onBlur={(e) => {
        // Tab past the last link (or to anything outside) closes the ring.
        // Shift+Tab back to the trigger keeps it open.
        const to = e.relatedTarget as Node | null;
        if (!to || rootRef.current?.contains(to) || trigger?.current?.contains(to)) return;
        onClose();
      }}
    >
      <div className="rm-ring" style={{ left: cx, top: cy, width: size, height: size }}>
        <svg
          className="rm-svg"
          viewBox={`${-radius} ${-radius} ${size} ${size}`}
          aria-hidden="true"
        >
          <defs>
            {/* the same liquid refraction the nav uses, so the ring reads as
                the same material rather than as a different component */}
            <filter id="rm-liquid" x="-20%" y="-20%" width="140%" height="140%" colorInterpolationFilters="sRGB">
              <feTurbulence type="fractalNoise" baseFrequency="0.02 0.03" numOctaves="2" seed="9" result="n" />
              <feGaussianBlur in="n" stdDeviation="1.1" result="ns" />
              <feDisplacementMap in="SourceGraphic" in2="ns" scale="7" xChannelSelector="R" yChannelSelector="G" />
            </filter>
            {/* neutral steel, darker in the troughs than it was on the dark
                ground, so the band still reads as metal over a pale veil */}
            <linearGradient id="rm-metal" x1="0" y1="0" x2="0.4" y2="1">
              <stop offset="0%" stopColor="#f6f7f7" />
              <stop offset="34%" stopColor="#b9bdc0" />
              <stop offset="52%" stopColor="#e7e9ea" />
              <stop offset="76%" stopColor="#9ea3a6" />
              <stop offset="100%" stopColor="#d6d9db" />
            </linearGradient>
          </defs>

          <g filter="url(#rm-liquid)">
            {items.map((_, i) => (
              <path
                key={`ring${i}`}
                className={cn("rm-outer", active === i && "is-active")}
                d={slicePath(i, items.length, ringOuter, ringInner)}
              />
            ))}
          </g>

          {items.map((item, i) => {
            const mid = START_ANGLE + slice * i;
            const g = polarToCartesian(glyphRing, mid);
            const on = active === i;
            return (
              <g
                key={item.id}
                className="rm-slice"
                onPointerEnter={() => setActive(i)}
                onPointerLeave={() => setActive((a) => (a === i ? null : a))}
                onClick={() => go(i)}
              >
                <path
                  className={cn("rm-wedge", on && "is-active")}
                  d={slicePath(i, items.length, wedgeOuter, wedgeInner)}
                />
                <g className={cn("rm-glyph", on && "is-active")} transform={`translate(${g.x} ${g.y})`}>
                  <g transform="translate(-12 -12)">{item.glyph}</g>
                </g>
              </g>
            );
          })}

          <circle className="rm-centre" cx={0} cy={0} r={centre} />
          {/* the label lives in the middle, so no pip there to collide with it */}
          <circle className="rm-pip" cx={0} cy={centre - 7} r={2.5} />
        </svg>

        {/* One real link per wedge, centred on its glyph. The mouse goes
            through them to the wedge underneath; the keyboard lands on them. */}
        <nav className="rm-keys" aria-label="Quick menu">
          {items.map((item, i) => {
            const g = polarToCartesian(glyphRing, START_ANGLE + slice * i);
            return (
              <a
                key={item.id}
                ref={(el) => {
                  keyRefs.current[i] = el;
                }}
                className="rm-key"
                href={item.href}
                aria-label={item.label}
                style={{ left: radius + g.x, top: radius + g.y }}
                onFocus={() => setActive(i)}
                onBlur={() => setActive((a) => (a === i ? null : a))}
                onKeyDown={(e) => {
                  if (e.key === " ") {
                    e.preventDefault();
                    e.currentTarget.click();
                  }
                }}
                onClick={(e) => {
                  // the site's link handler (SmoothScroll) has usually taken
                  // it already; if not, go the way a wedge click does
                  if (!e.defaultPrevented) {
                    e.preventDefault();
                    if (!goTo(item.href)) router.push(item.href);
                  }
                  close();
                }}
              />
            );
          })}
        </nav>

        {/* the label reads in the middle, where the eye already is; a screen
            reader hears the focused link's own name instead */}
        <span className="rm-label" aria-hidden="true">
          {active != null ? items[active].label : "Next Gen"}
        </span>
      </div>
    </div>
  );
}
