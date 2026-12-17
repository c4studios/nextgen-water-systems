import { MachineDevClient as MachineDev } from "@/components/machine/MachineDevClient";

/**
 * The model viewer. A development aid for checking the machine against the
 * supplier's photographs; in production it renders nothing of note and is
 * kept out of the sitemap and the nav.
 */

export const metadata = { title: "Model viewer", robots: { index: false, follow: false } };

export default function Page() {
  if (process.env.NODE_ENV === "production") {
    return <main id="main" style={{ padding: 40, fontFamily: "sans-serif" }}>Not available.</main>;
  }
  return <MachineDev />;
}
