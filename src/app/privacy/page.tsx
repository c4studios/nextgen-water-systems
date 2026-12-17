import type { Metadata } from "next";
import Link from "next/link";
import { Sheet, Block } from "@/components/site/Sheet";
import { JsonLd } from "@/components/site/JsonLd";
import { breadcrumbJsonLd } from "@/lib/jsonld";
import { pageOg } from "@/lib/seo";
import { CONTACT } from "@/content/plates";
import { FORM_ENDPOINT } from "@/content/booking";

/**
 * PRIVACY (ship audit F1, 3 Dec 2026). A DRAFT, and it says so on the page.
 *
 * Written only from what the code does: the fields come from BookingForm.tsx,
 * the route they take from app/api/booking/route.ts, the browser storage from
 * the components that write sessionStorage. Every fact the code cannot tell
 * us is a visible [PLACEHOLDER] for the client to fill. It gives no view on
 * which law applies or what it requires; that is for the client's adviser.
 * Contact is the phone number already on /contact/, and nothing else.
 *
 * The Resend line rests on Resend's own privacy policy
 * (resend.com/legal/privacy-policy, read 3 Dec 2026), which says it transfers
 * data to the United States and processes it there.
 *
 * Three statements were corrected after a review on 3 Dec 2026, and each now
 * has code under it. "The form will not send without them": BookingForm.tsx
 * sends nothing at all with scripts off. The flood paragraph: route.ts keeps
 * each address and the times of its posts, where the page used to say only a
 * count (change that paragraph and overLimit() together). "Hosted by Vercel"
 * is false on the GitHub Pages copy, which has no server and whose form never
 * sends, so that copy carries a visible note saying so (FORM_ENDPOINT is null
 * there and nowhere else).
 */
export const metadata: Metadata = {
  title: "Privacy",
  description:
    "This page says what the Next Gen Water Systems booking form collects and where it goes. It also says how to ask about the details we hold.",
  alternates: { canonical: "/privacy/" },
  openGraph: pageOg("/privacy/", "Privacy | Next Gen Water Systems"),
};

const RESEND_PRIVACY = "https://resend.com/legal/privacy-policy";

export default function PrivacyPage() {
  const tel = CONTACT.phone.replace(/\s/g, "");
  return (
    <>
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "Privacy" }])} />
      <Sheet
        sheet="11"
        kicker="Privacy"
        title={
          <>
            How we handle
            <br />
            your details.
          </>
        }
        lead="This page says what the booking form collects and where it goes. It also says how to ask about the details we hold."
        byline="Draft, dated 3 December 2026."
        cta={false}
      >
        <p className="privacy-draft">
          <mark className="placeholder">
            [PLACEHOLDER: this wording is a draft and waits for Next Gen Water Systems to approve it]
          </mark>
        </p>

        <Block title="What the booking form asks for">
          <dl className="spec">
            <div>
              <dt>Name, suburb and phone</dt>
              <dd>We need these three to call you back. The form will not send without them.</dd>
            </div>
            <div>
              <dt>Preferred day</dt>
              <dd>If you give one. It is optional.</dd>
            </div>
            <div>
              <dt>Test or quote</dt>
              <dd>Whether you asked for the free water test or for a quote.</dd>
            </div>
            <div>
              <dt>About your water</dt>
              <dd>
                Anything you picked on the site about your water, such as what you notice on the kettle. It goes with the
                booking so the plumber knows what to look for.
              </dd>
            </div>
          </dl>
        </Block>

        <Block title="What happens when you press send">
          {!FORM_ENDPOINT && (
            <p>
              <mark className="placeholder">
                [PREVIEW COPY: this copy of the site has no server, so its booking form does not send. This section
                describes the copy of the site that runs on Vercel.]
              </mark>
            </p>
          )}
          <p>
            The form sends your details to this website&rsquo;s server. The server puts them into an email and sends it
            through Resend, an email delivery service. This website does not save a copy of your booking anywhere of its
            own.
          </p>
          <p>
            The email goes to{" "}
            <mark className="placeholder">
              [PLACEHOLDER: who receives booking requests, and whether the installer also receives them]
            </mark>
            .
          </p>
          <p>
            Resend&rsquo;s{" "}
            <a className="doc-inline" href={RESEND_PRIVACY} target="_blank" rel="noopener">
              privacy policy
            </a>{" "}
            says it transfers data to the United States and processes it there.
          </p>
          <p>
            To stop the form being flooded, the server notes the network address each request comes from and when it
            arrived. It counts how many came from that address in the last ten minutes. These notes sit in the
            server&rsquo;s memory and are not saved. The server clears the old ones as new requests arrive.
          </p>
          <p>
            The site is hosted by Vercel.{" "}
            <mark className="placeholder">
              [PLACEHOLDER: what the hosting provider records about each visit, and for how long]
            </mark>
          </p>
        </Block>

        <Block title="How long we keep it">
          <p>
            <mark className="placeholder">[PLACEHOLDER: how long booking details are kept]</mark>
          </p>
        </Block>

        <Block title="What stays in your browser">
          <p>
            Some answers you give on the site are kept in your browser&rsquo;s session storage, so the booking form can
            fill them in for you. Your suburb and what you notice on the kettle are two of them. They stay on your device
            and are cleared when you close the tab. They only leave your device if you send the booking form.
          </p>
          <p>The site sets no cookies. It has no analytics or advertising trackers.</p>
        </Block>

        <Block title="Asking about your details">
          <p>
            Call{" "}
            <a className="doc-inline" href={`tel:${tel}`}>
              {CONTACT.phone}
            </a>{" "}
            to ask what details we hold about you, or to have them corrected. Call the same number if you want to make a
            complaint about how they were handled. Aqua-Safe Plumbing &amp; Maintenance answer this number for Next Gen.
          </p>
          <p>
            <mark className="placeholder">
              [PLACEHOLDER: who handles privacy questions and complaints, and how soon they reply]
            </mark>
          </p>
          <p>
            You can also find the number on the{" "}
            <Link className="doc-inline" href="/contact/">
              contact page
            </Link>
            .
          </p>
        </Block>
      </Sheet>
    </>
  );
}
