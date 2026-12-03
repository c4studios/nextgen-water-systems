# Next Gen Water Systems website

This is the website for Next Gen Water Systems, a Perth business that sells
whole-home water filtration. Aqua-Safe Plumbing & Maintenance fit the systems,
and the site links to them. C4 Studios designed and built it.

The home page is a 3D model of the filter machine that opens up as you scroll.
The other pages explain how the system works and how it is fitted and serviced.
The booking form asks for a free in-home water test.

## What it is built with

- Next.js 16 with the App Router and React 19, in TypeScript.
- React Three Fiber and three.js draw the machine. GSAP and Lenis drive the scroll.
- Tailwind CSS 3 sits beside the plain CSS files in `src/app/`.
- pnpm 9 is the package manager. Its version is pinned in `package.json`.
- The GitHub workflow builds on Node 20.

## How the two targets deploy

Every push to `main` deploys to two places, and both are live.

| | Vercel | GitHub Pages |
|---|---|---|
| Address | https://nextgen-water-systems.vercel.app | https://c4studios.github.io/nextgen-water-systems/ |
| What gets built | A full Next.js app at the root path | A static export under `/nextgen-water-systems/` |
| What deploys it | The Vercel project `nextgen-water-systems`, linked to this repo, builds `main` | `.github/workflows/deploy.yml` deletes `src/app/api`, runs `pnpm build` and publishes `out/` |
| Booking form | Posts to `/api/booking/`, which emails the booking through Resend | Has no server to post to, so on send it shows the phone number and asks the visitor to call |
| Security headers | Sent, from `headers()` in `next.config.mjs` | Not sent. A static host cannot send them. |

`next.config.mjs` tells the two apart by the `VERCEL` environment variable,
which Vercel sets during its build. A production build without it becomes the
static export with the `/nextgen-water-systems` base path.

The Pages copy is the preview link the client has been reviewing, so it keeps
deploying on purpose.

Every canonical tag and sitemap entry points at
https://nextgenwatersystems.com.au (`SITE_ORIGIN` in `src/lib/jsonld.ts`).
Pointing that domain at the Vercel project is a launch step. Check where it
resolves before relying on it.

## Environment variables

Set these in Vercel under the project's Settings, Environment Variables.
`.env.example` lists them with notes. Never commit a real value.

- `RESEND_API_KEY` is required. It is the secret key the booking route sends
  with. Without it the route answers 503 and the form asks the visitor to call.
- `BOOKING_TO` is optional. It is the inbox that receives bookings. The
  fallback address is in `src/app/api/booking/route.ts`.
- `BOOKING_FROM` is optional. It is the sender address, and it must be on a
  domain verified in Resend. Its fallback is in the same file.

Do not set `NEXT_PUBLIC_BASE_PATH` yourself. `next.config.mjs` works it out and
`asset()` reads it.

## Running it on your machine

```bash
pnpm install
pnpm dev          # http://localhost:3000, no base path, booking route included
```

To try the booking route locally, put the variables above in `.env.local`. Git
ignores that file. A real key sends real email to the `BOOKING_TO` inbox, so use
a separate key for testing if you can.

`/dev/machine/` is a viewer for the 3D model. It only works under `pnpm dev`.
A production build shows the not-found page there.

Don't run `pnpm build` while `pnpm dev` is serving the same folder. Both write
to `.next`.

## Building both targets before you push

A push to `main` deploys both targets, so build both first.

The Vercel target:

```bash
VERCEL=1 pnpm build
VERCEL=1 pnpm start          # http://localhost:3000
```

In PowerShell, set the variable first with `$env:VERCEL = "1"`, then run
`pnpm build` and `pnpm start`.

The GitHub Pages target, done the way the workflow does it:

```bash
rm -rf src/app/api
pnpm build                    # writes the export to out/
git checkout -- src/app/api   # puts the booking route back
```

The export only works when it is served under `/nextgen-water-systems/`. Served
from a root path, every page loads without its styles and images. To look at it,
copy `out/` into a folder named `nextgen-water-systems` and serve the folder
above it with any static file server.

## Rules the code depends on

- Image and file URLs go through `asset()` from `src/lib/asset.ts`. A raw
  `/photos/x.jpg` works on Vercel and 404s on Pages.
- `LAUNCHED` in `src/lib/seo.ts` is `false`. While it is false every page
  carries `noindex` and `robots.txt` disallows everything. Leave it false until
  the client signs the site off and the domain serves the Vercel build.
- Every performance, health, award and finance figure on the site is a
  placeholder marked with `*`, waiting on NATA-accredited test certificates.
  Filtration claims are regulated. Only replace a placeholder with a number
  that is on a certificate.
- A fact the client still has to supply shows on the page as a visible
  `[PLACEHOLDER: ...]` mark. The privacy page at `/privacy/` has several, and
  its wording waits for the client's approval.
- `pnpm.overrides` in `package.json` pins `@types/three` and lifts
  `cross-spawn` past a known security advisory. Run `pnpm audit` before you
  remove either one.

## Rolling back a bad deploy

Both targets build from `main`, so reverting the commit fixes both:

```bash
git revert <bad-commit>
git push origin main
```

That rebuilds and redeploys both targets from the reverted code.

To put Vercel back faster without waiting for a build, use Instant Rollback in
the Vercel dashboard (https://vercel.com/docs/instant-rollback). Two things to
know about it:

- On the Hobby plan you can only roll back to the production deployment just
  before the current one. Pro and Enterprise can pick any earlier one.
- After a rollback, new pushes to `main` stop going live on their own. Once the
  fix is on `main`, promote its deployment in the dashboard so pushes go live
  again.

For GitHub Pages alone, open the Actions tab and re-run an earlier successful
run of "Deploy to GitHub Pages". A re-run builds the commit that run was for.
The next push to `main` replaces it.

## Rotating the email key

Do this if the Resend key may have leaked, or when someone who had it stops
working on the site.

1. In Resend, under API Keys, create a new key with sending access.
2. In Vercel, under the project's Settings, Environment Variables, replace the
   value of `RESEND_API_KEY` for Production. Do the same for Preview if it is
   set there.
3. Redeploy production. Vercel only applies a changed variable to new
   deployments.
4. Send one test booking from the live site and check it reaches the
   `BOOKING_TO` inbox.
5. Delete the old key in Resend.

## Where the rest lives

- `DESIGN.md` describes the look and the rules behind it.
- `src/content/` holds the words on the pages.
- `src/components/machine/` builds the 3D machine and
  `src/components/journey/` runs the home page scroll around it.
- `docs/filter-reference.md` and `docs/datasheet/` describe the filter hardware
  the model is drawn from.
- `scripts/lockup-paths.mjs` turns the cover lettering into outlines. Run
  `node scripts/lockup-paths.mjs` after changing the lockup in
  `src/components/machine/dims.ts`.
- `/preview/<option>/` pages are review copies of the home page with other hero
  designs. They carry `noindex` and are left out of the sitemap.

A few query switches help when checking the 3D. Each one is read in the file
named beside it.

- `?ngjp=0.5` holds the home page journey at that point in the scroll
  (`src/components/journey/Journey.tsx`).
- `?ngtier=low` forces a quality tier, also `medium` or `high`
  (`src/components/blueprint/quality.ts`).
- `?nglens=all` or `?nglens=none` turns the camera lens effects on or off
  (`src/components/machine/PostChain.tsx`).
- `?ngdiag` exposes the 3D scene to the browser console
  (`src/components/machine/MachineStage.tsx`).
