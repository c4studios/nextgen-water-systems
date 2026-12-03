import { NextResponse } from "next/server";
import { bookingProblems } from "@/content/booking";

/*
  Water-test booking endpoint.

  Runs on Vercel as a serverless function, which is the reason this project
  left static export. The booking form first had no endpoint at all: submit
  composed a prefilled email and handed the visitor to their mail app. That
  loses people at the one step the whole site exists to get them through, and
  it leaves the business no record of an enquiry that never got sent. The form
  no longer composes an email anywhere: when this route cannot send, the form
  says so and gives the phone number (components/site/BookingForm.tsx).

  Same shape as the Aqua-Safe enquiry route, deliberately: one pattern, one set
  of env vars, one thing to debug at 6pm on a Friday.

  Config via Vercel env vars (see .env.example):
    RESEND_API_KEY  — required, the secret Resend key. Never in the repo.
    BOOKING_TO      — inbox the requests land in.
    BOOKING_FROM    — verified sender, must be on a Resend-verified domain.
*/

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TO = process.env.BOOKING_TO || "hello@nextgenwatersystems.com.au";
const FROM =
  process.env.BOOKING_FROM || "Next Gen Website <bookings@nextgenwatersystems.com.au>";

type Payload = {
  name?: unknown;
  suburb?: unknown;
  phone?: unknown;
  day?: unknown;
  /** what they ticked in the site check, carried through from sessionStorage */
  taste?: unknown;
  /** "test" (the default) or "quote" */
  kind?: unknown;
  /** the trap field: no visitor sees or reaches it (BookingForm.tsx) */
  comments?: unknown;
};

/** A text field as one trimmed line. Line breaks and other control characters
 *  become a space: a browser's text box cannot hold them, a scripted post can,
 *  and the name and suburb go into the email's subject line. */
const clean = (v: unknown, max: number): string =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max) : "";

/* ---- abuse controls (ship audit F3, 3 Dec 2026) ----
   The form only ever posts a few hundred bytes of JSON from this site's own
   pages, so anything else is refused before the body is parsed. */

/** The booking JSON is a few hundred bytes. 10 KB leaves room and no more. */
const MAX_BODY = 10 * 1024;

/**
 * A cross-site page can make a visitor's browser post here without a preflight
 * by sending text/plain, so a present Origin must name this site's own host.
 * A request with no Origin at all (curl, a server) is let through to the other
 * checks: it is not a browser being used against its owner.
 */
function crossSite(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  const host = req.headers.get("host");
  try {
    return !host || new URL(origin).host !== host;
  } catch {
    return true; // "null" or garbage
  }
}

/* Rate limit: five posts per ten minutes per client address.
   BEST EFFORT, PER SERVER INSTANCE. Each address and the times of its posts
   live in this function's memory and nowhere else (app/privacy/page.tsx says
   so, in those terms: change the two together). Each Vercel instance keeps
   its own, and a cold start forgets them. It
   stops one visitor or one script hammering a warm instance, which is the
   common case for a small site. A shared limit needs a store (KV) or a Vercel
   Firewall rule, which is a project setting, not code. */
const WINDOW_MS = 10 * 60 * 1000;
const LIMIT = 5;
/** The most addresses remembered at once. Past it the least recently seen go
 *  first, so a flood from many addresses cannot grow the map without end. */
const MAX_KEYS = 500;
/** address -> the times of its posts inside the window, oldest first. The
 *  map's own order is least recently seen first (a post re-inserts its key). */
const hits = new Map<string, number[]>();

/** Vercel overwrites x-forwarded-for with the visitor's public address, so the
 *  caller cannot set it there (vercel.com/docs/headers/request-headers). */
function clientKey(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd && fwd.split(",")[0].trim()) || req.headers.get("x-real-ip") || "unknown";
}

/** Records this post and says whether the address is over the limit. */
function overLimit(key: string, now = Date.now()): boolean {
  // Every post first drops each address whose last post has aged out, so an
  // address is forgotten at the first post after its ten minutes are up. (An
  // instance that gets no further post keeps what it has until it stops. The
  // privacy page describes it that way.)
  for (const [k, times] of hits) {
    if (!times.length || now - times[times.length - 1] >= WINDOW_MS) hits.delete(k);
  }
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  // one more than the limit is all the answer needs, however fast they come
  if (recent.length > LIMIT + 1) recent.splice(0, recent.length - (LIMIT + 1));
  hits.delete(key);
  hits.set(key, recent);
  while (hits.size > MAX_KEYS) {
    const oldest = hits.keys().next().value;
    if (oldest === undefined) break;
    hits.delete(oldest);
  }
  return recent.length > LIMIT;
}

/** Reads the body up to `max` bytes. Null means it was larger. */
async function readCapped(req: Request, max: number): Promise<string | null> {
  const declared = Number(req.headers.get("content-length") || 0);
  if (declared > max) return null;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

const escapeHtml = (s: string): string =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export async function POST(req: Request) {
  if (crossSite(req)) {
    return NextResponse.json({ error: "Requests from other sites are not accepted." }, { status: 403 });
  }
  const type = (req.headers.get("content-type") || "").toLowerCase();
  if (!type.startsWith("application/json")) {
    return NextResponse.json({ error: "Send the form as JSON." }, { status: 415 });
  }
  // counted after the two checks above, so a page on another site cannot use
  // up a visitor's allowance by posting from their browser
  if (overLimit(clientKey(req))) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a few minutes, or call us." },
      { status: 429, headers: { "Retry-After": String(WINDOW_MS / 1000) } },
    );
  }
  const raw = await readCapped(req, MAX_BODY);
  if (raw === null) {
    return NextResponse.json({ error: "That request is too large." }, { status: 413 });
  }

  let body: Payload;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
    body = parsed as Payload;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  // The trap field is filled, so a form-filling bot sent this. Refused, and
  // nothing is emailed. It is a refusal and not a quiet 200 on purpose: if a
  // browser extension ever filled the field for a real person, a 200 would
  // show them "Request logged" over a booking nobody received. A refusal shows
  // them the phone number.
  if (clean(body.comments, 200)) {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const name = clean(body.name, 120);
  const suburb = clean(body.suburb, 120);
  const phone = clean(body.phone, 60);
  const day = clean(body.day, 120);
  const taste = clean(body.taste, 600);
  const quote = clean(body.kind, 12) === "quote";

  // Only three things are actually required to call someone back. Asking for
  // more on a free-test booking costs more enquiries than it saves. The form
  // runs the same check before it sends (content/booking.ts), and shows each
  // message under its own field.
  const fields = bookingProblems({ name, suburb, phone });
  if (Object.keys(fields).length) {
    return NextResponse.json(
      { error: "Please check the highlighted fields.", fields },
      { status: 422 },
    );
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    // Not wired yet (local dev, or the env var is missing on the host). On any
    // non-2xx the form tells the visitor it did not send and gives the phone
    // number, so they still get through.
    console.error("[booking] RESEND_API_KEY is not set, cannot send.");
    return NextResponse.json(
      { error: "The form isn't connected yet." },
      { status: 503 },
    );
  }

  const rows = (
    [
      ["Name", name],
      ["Phone", phone],
      ["Suburb", suburb],
      ["Preferred day", day || "Any"],
    ] as const
  ).filter(([, v]) => v);

  const subject = quote ? `Quote request: ${name} (${suburb})` : `Water test booking: ${name} (${suburb})`;
  const what = quote ? "Quote requested (the quote follows a free test)" : "Free water test requested";

  const html = `<div style="font-family:'Segoe UI',system-ui,-apple-system,sans-serif;color:#12242e;line-height:1.6;max-width:560px">
    <h2 style="margin:0 0 2px;color:#0f6fb0;font-size:19px">${what}</h2>
    <p style="margin:0 0 18px;color:#5a6b76;font-size:14px">Sent from the nextgenwatersystems.com.au booking form.</p>
    <table style="border-collapse:collapse;margin:0 0 18px;font-size:15px">
      ${rows
        .map(
          ([k, v]) =>
            `<tr><td style="padding:5px 18px 5px 0;color:#5a6b76;vertical-align:top;white-space:nowrap">${k}</td><td style="padding:5px 0;font-weight:600">${escapeHtml(
              v,
            )}</td></tr>`,
        )
        .join("")}
    </table>
    ${
      taste
        ? `<div style="padding:14px 16px;background:#eef6fa;border-radius:12px">
      <div style="color:#5a6b76;font-size:13px;margin-bottom:6px">What they said about their water</div>
      <div style="font-size:15px">${escapeHtml(taste)}</div>
    </div>`
        : ""
    }
  </div>`;

  const text =
    `${what}\n\n` +
    rows.map(([k, v]) => `${k}: ${v}`).join("\n") +
    (taste ? `\n\nWhat they said about their water:\n${taste}\n` : "\n");

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from: FROM, to: [TO], subject, html, text }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.error("[booking] Resend responded", res.status, detail);
      return NextResponse.json({ error: "Could not send just now." }, { status: 502 });
    }
  } catch (err) {
    console.error("[booking] send failed", err);
    return NextResponse.json({ error: "Could not send just now." }, { status: 502 });
  }

  return NextResponse.json({ ok: true });
}
