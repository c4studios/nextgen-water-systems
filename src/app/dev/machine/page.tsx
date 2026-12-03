import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MachineDevClient as MachineDev } from "@/components/machine/MachineDevClient";

/**
 * The model viewer. A development aid for checking the machine against the
 * supplier's photographs. It works under `next dev`; a production build
 * answers with the site's 404 (it used to answer 200 with "Not available.",
 * a soft 404: ship audit F24). Kept out of the sitemap and the nav.
 */

// notFound() here as well as in the page: otherwise this page's own title,
// robots tag and the layout's canonical still reached the 404's head
export function generateMetadata(): Metadata {
  if (process.env.NODE_ENV === "production") notFound();
  return { title: "Model viewer", robots: { index: false, follow: false } };
}

export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return <MachineDev />;
}
