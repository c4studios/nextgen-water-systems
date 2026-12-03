"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { SIGNS_KEY } from "@/content/signs";

/* what the hero options hand over (components/site/heroes): the answer to
   "what's your water doing?" and a checked suburb */
const ASK_KEY = "ngw:ask";
const SUBURB_KEY = "ngw:suburb";
import { CONTACT } from "@/content/plates";
import { FORM_ENDPOINT, bookingProblems, type BookingField } from "@/content/booking";

type Problems = Partial<Record<BookingField, string>>;
const FIELD_ORDER: BookingField[] = ["name", "suburb", "phone"];

/*
  The booking form, lifted out of the homepage tail so the water-test page can
  carry the same one. POSTs to FORM_ENDPOINT when there is one. When there is
  not, or the post fails, it says so and gives the phone number, so the button
  is never dead.
*/

type SubmitState = "idle" | "sending" | "logged" | "error";

export type BookingKind = "test" | "quote";

/**
 * `extra` is an optional block set between the fields and the button (the home
 * page's taste check). The fields come first: they are the booking. When the
 * visitor has already said what their water is doing, further up the page, the
 * extra folds away behind one quiet line instead of asking again.
 */
export function BookingForm({ kind = "test", extra }: { kind?: BookingKind; extra?: ReactNode }) {
  const [state, setState] = useState<SubmitState>("idle");
  const [extraOpen, setExtraOpen] = useState(false);
  // What the visitor told the taste key upstream. It rides along so the
  // technician knows what he is walking into before he is on the doorstep,
  // which is the whole reason that component earns its place.
  const [tasteOnly, setTasteOnly] = useState("");
  // and what they ticked under the kettle photograph (content/signs.ts)
  const [signs, setSigns] = useState("");
  const [ask, setAsk] = useState("");
  const taste = [ask, signs && `noticed ${signs}`, tasteOnly].filter(Boolean).join("; ");
  const suburbRef = useRef<HTMLInputElement>(null);

  // Field problems show under their own field (ship audit F14). The form has
  // noValidate so the browser's own bubbles stay out of it: they vanish after a
  // few seconds and a screen reader may never hear them. After a failed submit
  // the first field with a problem takes focus, once the message is rendered,
  // so its error is read out with it.
  const uid = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const loggedRef = useRef<HTMLDivElement>(null);
  const [problems, setProblems] = useState<Problems>({});
  const focusFirst = useRef(false);
  const showProblems = (p: Problems) => {
    focusFirst.current = true;
    setProblems(p);
  };
  useEffect(() => {
    if (!focusFirst.current) return;
    focusFirst.current = false;
    const first = FIELD_ORDER.find((k) => problems[k]);
    const el = first && formRef.current?.elements.namedItem(first);
    if (el instanceof HTMLElement) el.focus();
  }, [problems]);
  // the confirmation replaces the form, so focus goes to it rather than
  // falling back to the top of the page
  useEffect(() => {
    if (state === "logged") loggedRef.current?.focus();
  }, [state]);
  const errId = (k: BookingField) => `${uid}-${k}-err`;
  const invalid = (k: BookingField) => (problems[k] ? { "aria-invalid": true, "aria-describedby": errId(k) } : {});
  const errLine = (k: BookingField) =>
    problems[k] ? (
      <p className="tform-field-err" id={errId(k)}>
        {problems[k]}
      </p>
    ) : null;
  // typing in a field clears its message
  const onInput = (e: FormEvent<HTMLFormElement>) => {
    const k = (e.target as HTMLInputElement).name as BookingField;
    if (problems[k])
      setProblems((prev) => {
        const next = { ...prev };
        delete next[k];
        return next;
      });
  };

  useEffect(() => {
    const read = () => {
      try {
        setTasteOnly(sessionStorage.getItem("ngw:taste") || "");
        setSigns(sessionStorage.getItem(SIGNS_KEY) || "");
        setAsk(sessionStorage.getItem(ASK_KEY) || "");
        fillSuburb(sessionStorage.getItem(SUBURB_KEY) || "");
      } catch {
        /* private mode */
      }
    };
    read();
    const onTaste = (e: Event) => setTasteOnly((e as CustomEvent<string>).detail || "");
    const onSigns = (e: Event) => setSigns((e as CustomEvent<string>).detail || "");
    const onAsk = (e: Event) => setAsk((e as CustomEvent<string>).detail || "");
    const onSuburb = (e: Event) => fillSuburb((e as CustomEvent<string>).detail || "");
    // a checked suburb fills the field only while it is empty: never over
    // something the visitor typed themselves
    function fillSuburb(v: string) {
      const input = suburbRef.current;
      if (v && input && !input.value.trim()) input.value = v;
    }
    window.addEventListener("ngw:taste", onTaste);
    window.addEventListener(SIGNS_KEY, onSigns);
    window.addEventListener(ASK_KEY, onAsk);
    window.addEventListener(SUBURB_KEY, onSuburb);
    return () => {
      window.removeEventListener("ngw:taste", onTaste);
      window.removeEventListener(SIGNS_KEY, onSigns);
      window.removeEventListener(ASK_KEY, onAsk);
      window.removeEventListener(SUBURB_KEY, onSuburb);
    };
  }, []);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (state === "sending") return;
    const data = Object.fromEntries(new FormData(e.currentTarget).entries()) as Record<string, string>;
    const found = bookingProblems({ name: data.name?.trim(), suburb: data.suburb?.trim(), phone: data.phone?.trim() });
    if (Object.keys(found).length) {
      setState("idle");
      showProblems(found);
      return;
    }
    setProblems({});
    data.kind = kind;
    // the site check rides along, so the technician knows what he is looking
    // for before he is on site
    if (taste) data.taste = taste;
    // There is no Next Gen mailbox yet, so nothing here composes an email: when
    // the form cannot post (the static preview has no endpoint, or the endpoint
    // cannot send), the visitor gets the phone number, which is real.
    const handOff = () => setState("error");
    if (!FORM_ENDPOINT) {
      handOff();
      return;
    }
    try {
      setState("sending");
      const res = await fetch(FORM_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(data),
      });
      if (res.ok) {
        setState("logged");
        return;
      }
      // The route found a field problem the check above did not: show it
      // under the field, the same way.
      if (res.status === 422) {
        const body = (await res.json().catch(() => null)) as { fields?: Problems } | null;
        const fields = body?.fields && typeof body.fields === "object" ? body.fields : null;
        if (fields && FIELD_ORDER.some((k) => typeof fields[k] === "string")) {
          setState("idle");
          showProblems(fields);
          return;
        }
      }
      // The endpoint exists but could not send (most likely RESEND_API_KEY is
      // not set yet), or it refused the post: 403 cross-site, 413 too large,
      // 415 not JSON, 429 too many in ten minutes. Every one of those gets the
      // same "didn't send, call us" line, because the phone always works.
      handOff();
    } catch {
      handOff();
    }
  };

  if (state === "logged") {
    // The moment after someone hands over a phone number is the one they are
    // least sure about. Say what happens next, in order, and promise nothing
    // about timing that the installer has not agreed to.
    return (
      <div className="tform-logged" role="status" tabIndex={-1} ref={loggedRef}>
        <span className="tform-stamp">Request logged</span>
        <p>
          {kind === "quote"
            ? "Done. Here is what happens now."
            : "Done, and there is no obligation after the test. Here is what happens now."}
        </p>
        <ol className="tform-next">
          <li>We call you on the number you left to agree a day.</li>
          <li>A licensed plumber tests your water at your own kitchen tap.</li>
          <li>
            {kind === "quote"
              ? "You get the result explained, and the quote is written for your house."
              : "You get the result explained. A quote follows only if you ask for one."}
          </li>
        </ol>
        <p className="tform-next-call">
          Rather not wait? Call <a href={`tel:${CONTACT.phone.replace(/\s/g, "")}`}>{CONTACT.phone}</a>.
        </p>
      </div>
    );
  }

  return (
    /* method="dialog": the post is made by script (onSubmit), so with scripts
       off there is nothing this form can send. A form with no method submits
       as a GET, which put the visitor's name, suburb and phone in the address
       bar and sent nothing (review, 3 Dec 2026). Outside a <dialog> the dialog
       method does nothing at all, so the fields stay as typed and the line in
       the <noscript> below tells the visitor to call. */
    <form className="tform" method="dialog" onSubmit={onSubmit} onInput={onInput} noValidate ref={formRef}>
      {taste && (
        <p className="tform-carried">
          <span>What you told us</span>
          <b>{taste}</b>
          <input type="hidden" name="taste" value={taste} />
        </p>
      )}
      {/* A TRAP FOR FORM-FILLING BOTS (ship audit F3). No visitor sees or
          reaches this field, and the route refuses any post that fills it. It
          is display:none, which keeps it out of the tab order and away from
          screen readers. Two things keep browser autofill out of it: Chromium
          skips a field that cannot take focus, and the name is one no address
          book fills (`company`, the usual name for a trap, is one autofill
          does fill). Neither was tested in Safari or Firefox, which is why
          the route refuses a filled trap out loud instead of dropping it. */}
      <div className="tform-trap" hidden>
        <label>
          Leave this field empty
          <input name="comments" type="text" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>
      {/* Each message sits outside its label: text inside the label would
          become part of the field's name. */}
      <div className="tform-grid">
        <div className="tform-field">
          <label>
            <span>Name</span>
            <input name="name" type="text" autoComplete="name" required placeholder="Jane Citizen" {...invalid("name")} />
          </label>
          {errLine("name")}
        </div>
        <div className="tform-field">
          <label>
            <span>Suburb</span>
            <input
              ref={suburbRef}
              name="suburb"
              type="text"
              autoComplete="address-level2"
              required
              placeholder="e.g. Joondalup"
              {...invalid("suburb")}
            />
          </label>
          {errLine("suburb")}
        </div>
        <div className="tform-field">
          <label>
            <span>Phone</span>
            <input name="phone" type="tel" autoComplete="tel" required placeholder="04xx xxx xxx" {...invalid("phone")} />
          </label>
          {errLine("phone")}
        </div>
        <div className="tform-field">
          <label>
            <span>Preferred day (optional)</span>
            <input name="day" type="text" />
          </label>
        </div>
      </div>
      {extra &&
        (ask || signs ? (
          <div className="tform-extra">
            {!extraOpen && (
              <button type="button" className="tform-extra-open" aria-expanded="false" onClick={() => setExtraOpen(true)}>
                Add how it tastes
                <span> (optional)</span>
                <i aria-hidden="true" />
              </button>
            )}
            {extraOpen && extra}
          </div>
        ) : (
          <div className="tform-extra">{extra}</div>
        ))}
      <noscript>
        <p className="tform-err">
          This form can&rsquo;t send from this browser. Call {CONTACT.phone} and we&rsquo;ll book it over the phone.
        </p>
      </noscript>
      <div className="tform-actions">
        {/* aria-disabled rather than disabled while sending: a disabled button
            drops keyboard focus to the page body, so after a failed send the
            visitor had to start again from the top */}
        <button className="tform-submit lm" type="submit" aria-disabled={state === "sending" || undefined}>
          {state === "sending" ? "Sending…" : kind === "quote" ? "Ask for a quote" : "Book your free water test"}
        </button>
        <a className="tform-call" href={`tel:${CONTACT.phone.replace(/\s/g, "")}`}>
          or call {CONTACT.phone}
        </a>
      </div>
      <p className="tform-after">
        {kind === "quote"
          ? "We call you to talk it through and agree a day for the free test the quote follows."
          : "We call you to agree a day. The test is free, and nothing follows it unless you ask."}
      </p>
      {/* the collection notice (ship audit F1): one line, linking to the page
          that says where the details go */}
      <p className="tform-privacy">
        We use these details to call you back. <Link href="/privacy/">How we handle your details</Link>
      </p>
      {state === "error" && (
        <p className="tform-err" role="alert">
          That didn&rsquo;t send. Call {CONTACT.phone} and we&rsquo;ll book it over the phone.
        </p>
      )}
    </form>
  );
}
