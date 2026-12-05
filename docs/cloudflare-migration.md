# Cloudflare Migration — Runbook and Verification

Branch: `feat/cloudflare-workers-d1`
Issue: #25 — Migrate from Vercel to Cloudflare (Workers + D1)

## Status

Code, schema, and the OpenNext build are in place. The following were verified
locally against the real Cloudflare Components (workerd + D1):

- `next build` (Vercel-compatible path) — passes
- `opennextjs-cloudflare build` (Workers bundle) — passes
- `tsc --noEmit` — passes
- `eslint` — 0 errors (12 warnings, mostly unused imports in untouched files)
- `vitest run` — passing (in-memory path)
- Local Worker + D1 end-to-end — login, session, admin dashboard, parent
  signup/cancel, one-time magic links, new-profile creation

Not done: `wrangler deploy` and a Cloudflare-backed PR preview. Those need a
Cloudflare account, a D1 database, and the email secret/variable (see
[Deploy checklist](#deploy-checklist)). The branch is ready for that handoff.

## Architecture

```
Next.js 16 App Router
  → OpenNext Cloudflare adapter (open-next.config.ts)
  → Cloudflare Worker (wrangler.jsonc)
      → D1 binding `DB` (SQLite)
      → ASSETS binding (static/RSC payloads)
```

`lib/db/index.ts` selects the implementation per process:

- **Workers runtime**: `getCloudflareContext().env.DB` is present → D1 repos.
- **Plain `next dev`/build and Vitest**: no binding → in-memory mock repos.

The in-memory store stays as the local dev/test path and as the fallback. The
Supabase implementations, `@supabase/*` dependencies, `middleware.ts`, and the
legacy `supabase/` SQL folder were removed.

Magic-link tokens moved from process memory to the `magic_tokens` D1 table, so
they work across Workers isolates and are one-time / 15-minute TTL. The session
cookie (`sr-mock-session`) still contains the email, and the auth repo resolves
it to a D1 profile.

## Data model

`migrations/0001_init.sql`:

| Table | Purpose |
| --- | --- |
| `profiles` | admin/parents, unique phone/email |
| `sections` | classrooms |
| `holidays` | academic-year holidays |
| `blackout_days` | global/section-specific closures |
| `menus` / `menu_items` | global and per-section menus |
| `children` / `parent_children` | roster and parent links |
| `schedules` / `slots` | generated month schedules and sign-up slots |
| `swap_requests` | parent-to-parent swap requests |
| `notifications_log` | reminder/swap notification log |
| `magic_tokens` | one-time magic-link tokens |

`migrations/0002_seed.sql` seeds the same fixture set as the old in-memory
store: 3 sections, 5 profiles (1 admin, 4 parents), 7 children with links, the
10-item global menu, and 3 holidays. Schedules and slots are **not** seeded;
`getOrCreateSchedule()` generates them for the first view of a month (weekdays,
excluding the academic-year holidays and matching blackouts).

`lib/db/d1.ts` implements every repository contract with prepared statements.
Note the deliberate behaviours carried over from the in-memory version:

- Viewing a month creates its schedule/slots if missing.
- Admin "Generate" regenerates a month and clears its existing sign-ups
  (pre-existing behaviour).
- `cancel` enforces the 3-day cutoff; past dates are rejected.

## Local verification

```bash
npm run build:cf
npm run db:migrate:local
npm run preview:cf   # http://localhost:8787
```

Manual checks run against `http://localhost:8787` (workerd + local D1):

1. `GET /login` → 200.
2. `POST /login/form` with `ssr-admin@quectops.com` → 303; a row is inserted in
   `magic_tokens`.
3. `GET /login/verify?token=...` → 303 `/`; replaying the same token →
   `Invalid or expired magic link`; garbage token → same error.
4. `GET /` with the session cookie → 200, admin identity and December 2026
   schedule.
5. `GET /admin`, `/admin/menus`, `/admin/roster`, `/admin/defaulters` → 200.
6. Log in as `ssr-priya@quectops.com`; `/section/env-1` shows her children and
   the December 2026 calendar; `/section/env-2` is read-only.
7. Sign up for a future slot through the UI → the D1 row is `filled` with the
   correct child/parent/menu; the dashboard count updates.
8. Cancel that future slot through the UI → the row returns to `open`
   (a past date is correctly rejected by the 3-day cutoff).
9. Log in with a new email → a `profiles` row is created and the session works.

A production `next build` and the in-memory Vitest suite also pass, so the
Vercel/local-dev path is not regressed.

## Deploy checklist

1. `npx wrangler login`
2. `npx wrangler d1 create snack-roster` — copy the printed `database_id` into
   `wrangler.jsonc` (the committed value is a local-dev placeholder).
3. `npx wrangler d1 migrations apply snack-roster --remote`
4. Set the email secret and account id:
   ```bash
   npx wrangler secret put CLOUDFLARE_API_TOKEN
   npx wrangler vars set CLOUDFLARE_ACCOUNT_ID <account-id>
   ```
   The token needs the Email Sending API permission. Without them the login
   route falls back to printing the link to logs (fine for local demos, not
   for real users).
5. `npm run deploy:cf` (builds with OpenNext and deploys).
6. Smoke test: log in as the admin, open `/admin`, sign up/cancel a slot as a
   parent, and confirm the D1 rows with
   `npx wrangler d1 execute snack-roster --remote --command "SELECT ..."`.

## Notes / limits

- The D1 `database_id` placeholder is required by Wrangler's config schema but
  is not a real database; remote commands fail until step 2 is done.
- The email sender still uses the Cloudflare Email Sending REST API with an
  API token. A scoped Email Sending API token (or the bound Email
  binding, if preferred) is the next key decision.
- There is no remote preview/deploy yet, so the issue's "Cloudflare PR preview
  with URL" criterion is still open.
- The app still uses the mock email login by design for pre-prod; swapping in a
  real auth provider would touch `lib/db/auth` and the login routes only.