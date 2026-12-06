# Inner Turn desk

Protected desk for [Inner Turn](https://innerturn.com.au), the Melbourne short-stay changeover desk run by Kwan J Ajak. It extends the Stytch + Netlify Next.js example in this repo (Pages router). The public marketing site stays in `Kwan-au/inner-turn` and is not part of this app.

The operator does not clean or hold keys. The desk prices a turn, confirms it, and dispatches only a contractor who is on FILE: ABN, current public-liability certificate of currency, signed agreement, locked rates, and bank details received.

## Locked public card

Do not change these without an explicit instruction. They live in `lib/pricing.js`.

| Beds | Card | Same-day extra |
| --- | --- | --- |
| 1 | $149 | +$40 |
| 2 | $189 | +$50 |
| 3 | $229 | +$60 |
| 4 | $279 | +$70 |

- Event week is +25% of the card only. The same-day extra stays at the dollar amount above.
- Trial is −$15, once per client email, and only when the margin floor still holds.
- GST is not charged (not registered). Quotes show **GST not charged** and never add GST.

Margin floor:

- 1-bed contractor pay is locked at $110–$129, and desk keep must stay at least $20.
- 2-bed contractor pay is locked at $159 or less. Minimum desk keep of $30 is **inferred** from $189 − $159. Say if that inference is wrong.
- 3-bed and 4-bed minimum desk keep are placeholders ($40 and $50) marked `TODO(Kwan)`. Set `MARGIN_FLOOR_3_BED_CENTS` and `MARGIN_FLOOR_4_BED_CENTS` to replace them. Those env vars cannot weaken the locked card or the 1-bed / 2-bed pay caps.

The calculator refuses a quote that breaks the floor. A 3-bed or 4-bed trial cannot be confirmed until a FILE contractor whose locked rate clears the floor is chosen.

## Roles

Enforced on the server with the Stytch Node SDK. A cookie or a React check is not enough. Roles live in the desk store. Stytch `trusted_metadata` is only a copy.

| Role | Access |
| --- | --- |
| Admin | Full desk, invites, FILE register including bank details and the full ABN |
| Manager | Leads and turns for their own lots. FILE register with ABN masked and bank details removed |
| Contractor | Assigned turns, and the photo pack upload. Sign-in works only while they are on FILE |

Admin and manager are invite-only. There is no open sign-up. The first admin is the address in `INNER_TURN_ADMIN_EMAILS`.

Bank details and the full ABN are removed in the API and in server-rendered props for every role except admin. The mask keeps the last 3 digits of the ABN.

Every status change and every payment writes an activity row: who, when, what, before, after.

Turn statuses, in order only: `LEAD → CONFIRMED → DISPATCHED → PHOTO PACK RECEIVED → INVOICED → PAID`.

## What is stored

The repository interface is `lib/store`. Swap in Airtable, Google Sheets, or Supabase behind that interface later.

| Driver | When | What persists |
| --- | --- | --- |
| `file` | Default for `next dev` | `.data/state.json` and `.data/attachments/` on disk. Gitignored. Lost if that disk goes away. |
| `memory` | Tests, or `STORE_DRIVER=memory` | Nothing. |
| `blobs` | Default when `NETLIFY=true` | Production uses the site-wide Netlify Blobs store `inner-turn-ops` in `ap-southeast-2` (override with `INNER_TURN_BLOBS_REGION`). It survives production deploys. Preview and branch deploys use a different store name so they do not write production data. |

Netlify Blobs is object storage, not a database. This driver keeps the desk in one JSON document. Last write wins. Do not treat it as safe for overlapping editors. Replace the adapter before more than one person is saving at the same time. Changing the Blobs region later does not move existing data.

Photo packs store the image bytes (max 4 files, 700 KB each) in that same store, behind an authenticated download route.

## Stytch dashboard (Kwan does this)

1. Create or open the Stytch project. Start in **Test**.
2. [Frontend SDKs](https://stytch.com/dashboard/sdk-configuration): enable the SDK. Add authorized domains for local (`http://localhost:3000` if you use `next dev`, or `http://localhost:8888` if you use `netlify dev`) and for the Netlify site origin.
3. [Redirect URLs](https://stytch.com/dashboard/redirect-urls): add `{origin}/authenticate` as **Login** and **Sign-up**. Sign-up is required because an invited person’s first link creates their Stytch user. Example: `http://localhost:3000/authenticate` and `https://YOUR-SITE.netlify.app/authenticate`.
4. Enable **Email Magic Links**.
5. Optional: [Google OAuth](https://stytch.com/dashboard/oauth). The button is on the sign-in page. An unknown Google account is rejected and the session is revoked. Leave Google off if you do not want it.
6. Copy `project_id`, `secret`, and `public_token` from [API keys](https://stytch.com/dashboard/api-keys).

There is no public registration form. Magic links are sent by `POST /api/auth/magic-link` only after the email is a bootstrap admin, an invite, or a contractor currently on FILE.

## Environment variables

Copy `.env.example` to `.env.local`. No real values belong in git.

| Name | Purpose |
| --- | --- |
| `STYTCH_PROJECT_ENV` | `test` or `live` |
| `STYTCH_PROJECT_ID` | Stytch project id |
| `STYTCH_SECRET` | Stytch secret. Server only |
| `NEXT_PUBLIC_STYTCH_PUBLIC_TOKEN` | Stytch public token |
| `INNER_TURN_ADMIN_EMAILS` | Comma-separated bootstrap admin emails |
| `LEADS_WEBHOOK_SECRET` | Secret for `POST /api/leads/ingest` |
| `APP_BASE_URL` | Optional public origin for magic links |
| `STORE_DRIVER` | Optional `file`, `memory`, or `blobs` |
| `INNER_TURN_BLOBS_REGION` | Optional. Default `ap-southeast-2` |
| `MARGIN_FLOOR_3_BED_CENTS` | Optional TODO floor |
| `MARGIN_FLOOR_4_BED_CENTS` | Optional TODO floor |

On Netlify, set these in the site’s environment variable UI for **Functions** and **Builds** (the public token is inlined at build time). Redeploy after a change. This repo does not set or rotate live values.

## Run locally

```bash
npm install
cp .env.example .env.local
npm test
npm run dev
```

The app is at `http://localhost:3000`. `netlify dev` is also fine; it sets `NETLIFY=true`, so set `STORE_DRIVER=file` if you want the JSON file instead of the local Blobs sandbox.

Sign in with an email listed in `INNER_TURN_ADMIN_EMAILS`. Then add a lot, invite a manager, and add contractors on FILE.

## Quote webhook

`POST /api/leads/ingest` accepts a Netlify Forms webhook (`payload.data`) or a flat JSON body. Send header `x-inner-turn-webhook-secret`. The route does nothing useful until `LEADS_WEBHOOK_SECRET` is set. Leads with an unknown lot stay unassigned and are visible to admin only. Map the public form fields onto `name`, `email`, `phone`, `beds`, `address`, `date` (`YYYY-MM-DD`), `same_day`, `event_week`, `trial`, `notes`, and optional `lotId`.

## Scripts

- `npm test` — quote card, extras, event week, trial, floor, status transitions, FILE login, and role redaction
- `npm run dev` — Next.js dev server
- `npm run build` — production build

## TODO for Kwan

- Confirm or replace the inferred 2-bed desk keep of $30.
- Confirm 3-bed and 4-bed minimum desk keep (placeholders $40 and $50).
- Move the store off Netlify Blobs before concurrent writers matter.
- Event weeks are a checkbox. There is no calendar of event dates.
- Statuses do not move backwards. A confirmed trial that no contractor can legally take has to be fixed by the rate or the floor, not by reversing the turn.
- ABN is checked as 11 digits, not with the ABR checksum.
- Photo upload is capped at 4 images and 700 KB each.
- The public site and any live Netlify env vars were left alone. Nothing here has been deployed.
