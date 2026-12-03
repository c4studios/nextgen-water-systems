"use client";

import dynamic from "next/dynamic";

/**
 * Loads the model viewer in the browser only, since it needs WebGL. From Next 15
 * on, `ssr: false` is only allowed inside a client component, so the dev page
 * imports this rather than calling dynamic() itself.
 */
export const MachineDevClient = dynamic(() => import("@/components/machine/MachineDev").then((m) => m.MachineDev), {
  ssr: false,
});
