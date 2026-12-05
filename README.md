# Snack Roster

A Next.js (App Router) web app that automates school snack sign-ups, deployed on
**Cloudflare Workers** with **D1** for persistence. Mobile-first, PWA-ready, and
accessible via a single URL — no app store install needed.

> This branch migrates the app off the Supabase/Vercel setup described in the
> original README. `main` stays on the current path until this PR is merged.

## About / Purpose

Each classroom section (e.g. "Env-1", "Elementary", "Env-2") currently runs a
manual, paper-based monthly snack sign-up at the school noticeboard:

- Admin prints a blank calendar grid per section per month, with weekdays as
  slots and weekends/holidays blacked out.
- A fixed menu of ~10 snack items is posted alongside the calendar; each parent
  picks one item for their assigned date.
- Parents write their child's name into a date slot in person.
- Admin manually chases parents who haven't signed up, often into week 2–3 of
  the month.
- Parents have no reminder system and can forget their date.

**Snack Roster** replaces this with a digital PWA:

- **Auto-generated schedules** — weekdays only, holidays and blackout days
  excluded, per section, per month (no more manual drafting).
- **Parent self-service** — email magic-link login, sign up / edit / cancel up to
  days before the slot, and parent-to-parent swap requests.
- **Admin dashboard** — manage sections, holiday calendar, blackouts, menus
  (global + per-section overrides), roster (CSV import or manual), fill-status,
  and a defaulter list.
- **Reminder engine** — nagging reminders start 5 days before month start,
  continue 3 days into the new month for unsigned parents, then surface to the
  admin defaulter list.

See [`docs/snack-roster-app-prd.md`](docs/snack-roster-app-prd.md) for the full
product requirements and decisions log.

## Project Structure

```
school-snack-roster/
├── app/                    # Next.js App Router (all routes)
├── components/             # Shared design-system components
├── lib/                    # Server actions, DB layer, helpers
│   └── db/                 # Contracts + in-memory fallback and D1 implementations
├── migrations/             # D1 SQL migrations + seed data
├── public/                 # Static assets (favicon, icons, PWA manifest)
├── docs/                   # Product requirements and deployment runbook
├── open-next.config.ts     # OpenNext Cloudflare adapter config
└── wrangler.jsonc          # Workers + D1 binding config
```

The stakeholder demo is available at `/proto`. It uses fixed mock data and the
same React presentation components and global design tokens as the main app;
demo actions never call production server actions or modify the roster.

## What's built

- D1 schema and seed data (`migrations/0001_init.sql`, `0002_seed.sql`)
- Auto-schedule generation (weekdays only, holidays/blackouts excluded), lazily
  created for the first view of a month
- Admin: sections, holiday calendar, ad-hoc blackouts, roster (CSV + manual),
  fill-status dashboard, defaulter list
- Parent: email magic-link login (mock personas in pre-prod), cross-section
  read-only visibility, sign up / edit / cancel (3-day cutoff), swap requests
- Reminder log writes (**stubbed** — no real SMS/push sent yet, see below)
- Menu admin UI: edit the global menu and per-section overrides
- PWA: manifest + service worker, installable to home screen, basic
  offline app-shell caching (network-first)

## Not yet built

- Real SMS/push delivery (currently just logs to a table)
- Push notifications (the manifest/SW support install + offline caching,
  not push — that needs a push subscription flow + VAPID keys)
- A production identity provider: login is the mock email flow by design for
  pre-prod demos; the token store and profile lookup are already D1-backed.

## Local development (in-memory, no Cloudflare needed)

```bash
npm install
npm run dev
```

`npm run dev` uses the in-memory mock store. Send the magic-link form (or use a
demo persona) and open the link printed in the terminal. The in-memory store is
also what the test suite uses.

## Cloudflare preview (D1, local)

```bash
npm install
npm run build:cf            # Next.js + OpenNext Worker build
npm run db:migrate:local    # applies migrations/0001 + 0002 to local D1
npm run preview:cf          # Wrangler dev + the Worker, http://localhost:8787
```

The D1 seed creates the admin, parents, children, menu and holidays. Schedules
and slots are generated on first view. For the magic-link email locally, add a
`.dev.vars` file (git-ignored) with `CLOUDFLARE_ACCOUNT_ID` and
`CLOUDFLARE_API_TOKEN`; without it the link is printed to the Wrangler log.

## Deploy to Cloudflare

1. Create the D1 database and paste its `database_id` into `wrangler.jsonc`:
   ```bash
   npx wrangler login
   npx wrangler d1 create snack-roster
   npx wrangler d1 migrations apply snack-roster --remote
   ```
2. Set the email sender credentials as a Worker secret and the account id as a
   variable:
   ```bash
   npx wrangler secret put CLOUDFLARE_API_TOKEN
   npx wrangler vars set CLOUDFLARE_ACCOUNT_ID <your-account-id>
   ```
3. Deploy:
   ```bash
   npm run deploy:cf
   ```

The Worker serves the built Next.js app from `.open-next/`; assets and the D1
binding are wired in `wrangler.jsonc`. See
[`docs/cloudflare-migration.md`](docs/cloudflare-migration.md) for the full
runbook, data model, and the checks that were run.

## Environment variables

| Variable | Scope | Purpose |
| --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | Worker secret | Cloudflare Email Sending API token for magic-link email |
| `CLOUDFLARE_ACCOUNT_ID` | Worker variable | Cloudflare account id for the email API |

There are no Supabase URL/key variables. Local `next dev` needs none; the
in-memory mode prints the magic link to the terminal.

## Swapping in real SMS later

Reminder rows are written to `notifications_log` with `sent = false`. A
Cron Trigger can read unsent rows, call the SMS/WhatsApp provider, and flip
`sent` — no app code changes needed.
