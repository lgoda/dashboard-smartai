# Project Context

## Metadata

- Project: dashboard-smartai
- Version: 0.1.0
- Last updated: 2026-12-13
- Owner: Digital Smart Service (platform owner, Meta Tech Provider)

## Stack

- Languages: TypeScript 5 (strict not enforced at build: `ignoreBuildErrors: true`), SQL (Postgres 17)
- Frameworks: Next.js 15.5 App Router, React 19, Tailwind CSS 4
- Runtime: Node.js 20 on Vercel functions (one Edge route: `api/elevenlabs/conversations`)
- Package managers: npm (`package-lock.json`)
- Stack skills: messaging, integrations, n8n, conversational-agents, crm, voice-agents

## Architecture

- System type: monolith (Next.js app) + managed Postgres (Supabase cloud) + external automation (n8n, OpenWA gateway)
- Main modules: `src/app/api/*` (server routes, proxy to providers), `src/app/lib/*` (provider clients and helpers),
  `src/app/dashboard/*` (client pages), `supabase/migrations/*` (schema)
- Key data flow: browser (client components, Supabase session) -> Next.js API routes with `Authorization: Bearer <session>`
  -> Supabase (RLS per user) and external APIs (ElevenLabs, Retell, GoHighLevel, OpenWA, Stripe, Meta Graph).
  Scheduled work: n8n calls a route protected by `CRON_SECRET` (or, legacy, writes Supabase directly).

## Engineering Standards

- Code style: short modules and functions, docstring comments in Italian, no defensive code, no emojis in code or logs
- Naming conventions: camelCase in TS, snake_case in SQL, API routes kebab-case; UI text in Italian (`it-IT`)
- Branch/commit conventions: work on `main`; commit subject `<area>: <what changed>` in Italian, lower case
- PR and review rules: NEEDS CLARIFICATION (no PR template or CI found)

## Agent Instructions

- Do: read before write; validate each increment by hitting the route (no test suite); treat every live platform as production
- Avoid: `next build` while the dev server runs (corrupts `.next`); relying on the build to catch type errors;
  trusting `user_services` flags or plaintext provider keys for new security decisions (see `[context.backend]`)
- Definition of done: route or page exercised end to end, effect verified at the provider or in the DB, lint clean on touched files

---

<!-- DOMAIN CONTEXTS
     Each section below is loaded independently by its matching domain skill.
     Skills read only their own [context.<domain>] block — not the full file.
     Run `cmd.context` to populate all sections from repository evidence.
-->

## [context.backend]

- Language + runtime: TypeScript on Node.js 20 (Vercel functions, `maxDuration` 60 s where set in `vercel.json`)
- Framework: Next.js 15.5 route handlers under `src/app/api/`
- Entry points: `api/campaigns/*` (queue, imports, `process` scheduler), `api/whatsapp-business` (Meta Embedded Signup;
  sub-routes `webhook` (Meta events, HMAC), `tick` (clock, CRON_SECRET), `health` (daily heartbeat), `messages`, `media/[id]`,
  `contacts`, `exclusions`, `settings`, `alerts`), `api/admin/whatsapp-business` (admin view and actions),
  `api/whatsapp` (OpenWA instances, n8n agent, `ai_paused`), `api/ghl/*`, `api/retell/*`, `api/elevenlabs/*`,
  `api/billing/*`, `api/stripe/webhook`, `api/admin/*`, `api/chat` (n8n chat webhook proxy)
- Key services / business logic modules: `lib/whatsappCloud/` (`graph.ts` Graph API v26.0 client with discriminated result,
  `onboarding.ts`, `tokenCrypto.ts` AES-256-GCM, `connections.ts`; `send.ts` is the only path that sends to Meta;
  `ingest.ts` + `eventHandlers.ts` record-then-process webhook items; `subscription.ts` per-WABA override URL), `lib/ghlApi.ts`, `lib/retellApi.ts`, `lib/openwaApi.ts`,
  `lib/billingApi.ts`, `lib/contactParser.ts` (CSV/XLSX parsing, phone normalization to +39 E.164, mobile-only filter)
- Auth strategy: Supabase session token in `Authorization: Bearer`; the route builds an anon client with that header
  (RLS applies) or uses `supabaseAdmin()` (service role) for tables without policies. Machine callers: `CRON_SECRET`
  via `Authorization: Bearer`, `x-cron-secret` or `?secret=` (query string form is legacy, do not copy)
- External APIs consumed: Meta Graph (WhatsApp Cloud), GoHighLevel, Retell AI, ElevenLabs, OpenWA, Stripe, OpenAI, n8n webhooks
- Error handling conventions: routes return `{ error: <Italian message> }` with an HTTP status; provider clients return
  `{ ok, data | error }` (Meta) or `{ data, error }` (GHL); raw provider text is logged, not shown
- Logging approach: `console.*` with a `[area]` prefix, read through Vercel runtime logs; never log tokens, codes or secrets
- Performance constraints: 60 s function limit; 10 s timeout on Graph calls; PostgREST caps selects at 1000 rows (paginate)
- Known debts, parked by the owner (do not fix unasked, do not build on them): users can update their own
  `user_services` flags; `ghl_tokens`, `retell_tokens`, `openai_tokens` hold `api_token` in plaintext (CLAUDE.md says
  otherwise); the n8n campaign scheduler carries the Supabase service_role key in its nodes

## [context.frontend]

- Framework + version: Next.js 15.5 App Router, React 19, client components (`'use client'`) for all dashboard pages
- State management: local React state; `AuthProvider` context (`components/AuthProvider.tsx`) for session, profile, access token
- Routing: `src/app/dashboard/<section>/page.tsx`; sections shown in `components/Navigation.tsx` according to `user_services` flags
  (`has_consumo`, `has_whatsapp`, `has_whatsapp_business`); one "WhatsApp" menu groups OpenWA and WhatsApp Business
- Design system / component library: none; hand-written components in `src/app/components/`, icons in `components/icons.tsx`
- API communication layer: `fetch('/api/...', { headers: { Authorization: 'Bearer ' + accessToken } })`; Supabase JS client
  in the browser for a few direct reads and one Realtime channel (`billing_balance`)
- Styling conventions: Tailwind 4 with CSS variables from `globals.css` ("signal console" reskin): `--ink` page, `--surface`
  card, `--line` border, `--amber` single accent (primary action and live signal only), `--live` green for genuine live status,
  `--mute` secondary text; fonts Inter (text), Bricolage (display), Geist Mono (figures). CLAUDE.md colours are outdated
- i18n / accessibility requirements: Italian only; formal register; no accessibility standard recorded (NEEDS CLARIFICATION)
- Build tooling: `next build`; lint with `next lint` (ignored during builds)

## [context.data]

- Databases (type + name): Supabase cloud Postgres 17.6, project ref `rtsflvbigkwgxrballvq`
- ORM / query layer: `@supabase/supabase-js` (PostgREST) and Postgres functions called by RPC; no ORM
- Migration strategy: timestamped SQL files in `supabase/migrations/`, idempotent (`IF NOT EXISTS`, `DROP POLICY IF EXISTS`);
  the files are not a guaranteed mirror of the live DB (at least one migration is not applied): check live before relying on them
- Key models / entities: `campaigns`, `campaign_imports`, `campaign_contacts` (queue: queued, processing, sent_to_crm, error,
  excluded, completed), `campaign_logs`, `campaign_batch_logs`; functions `claim_next_contacts` (FOR UPDATE SKIP LOCKED) and
  `release_stale_contacts`; view `campaigns_ready_to_process`; `whatsapp_cloud_connections` (RLS on, no policy, server only);
  `whatsapp_instances` (OpenWA); `user_services`; `profiles` (role admin); `billing_*` (ledger in minutes, `credit_minutes`
  idempotent by key); `leads`, `conversations`, `*_tokens`
- Caching layer: none (60 s revalidation on ElevenLabs routes; `lib/pageCache.ts` in the browser)
- Data validation approach: manual checks in route handlers; DB CHECK constraints on status columns
- Backup / retention policy: NEEDS CLARIFICATION (Supabase defaults; no retention rule for messages or contacts)
- Live facts (2026-12-13): extensions installed: pg_graphql, pg_stat_statements, pgcrypto, supabase_vault, uuid-ossp;
  `pg_cron`, `pg_net`, `pgmq` available but not installed; Realtime publication covers `conversations`, `billing_balance`;
  campaign RLS lets the browser insert and update its own `campaign_contacts` rows

## [context.testing]

- Unit test framework: N/A — not detected
- Integration test approach: N/A — not detected; validate by calling routes and reading the DB
- E2E tooling: N/A — not detected
- Coverage targets: N/A — not detected
- Test data strategy: NEEDS CLARIFICATION (no designated test WhatsApp number or test tenant recorded)
- CI gate (pass/fail criteria): none; build ignores type and lint errors

## [context.devops]

- Cloud provider: Vercel (production) + Supabase cloud; a self-hosted option exists (`Dockerfile`, `docker-compose.prod.yml`, port 3002)
- Deployment method: Vercel deploy from `main` (NEEDS CLARIFICATION: auto-deploy or manual)
- CI/CD platform: none detected (`.github/` holds agent files only)
- Environment names (dev / staging / prod): local dev (`npm run dev`) and production; no staging
- Secrets management: Vercel environment variables (not readable through MCP: a missing variable shows only in runtime logs).
  Names in use: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`,
  `N8N_CHAT_WEBHOOK_URL`, `NEXT_PUBLIC_META_APP_ID`, `META_APP_SECRET`, `NEXT_PUBLIC_META_ES_CONFIG_ID`,
  `META_WEBHOOK_VERIFY_TOKEN`, `WHATSAPP_TOKEN_ENC_KEY`, `OPENWA_*`, `STRIPE_*`; new for WhatsApp direct:
  `WHATSAPP_WEBHOOK_URL` (without it no override URL is ever registered on Meta), `PLATFORM_ALERT_WEBHOOK_URL`,
  `PLATFORM_ALERT_WEBHOOK_SECRET` (optional external channel for platform alerts)
- Monitoring / alerting: Vercel runtime logs only; no alert channel configured
- Rollback procedure: redeploy the previous Vercel deployment; DB migrations have no down scripts
- Scheduling: n8n is the clock for `/api/billing/sync-retell` and (once imported) `/api/whatsapp-business/tick` every
  minute; one daily Vercel cron on `/api/whatsapp-business/health` (heartbeat)

## [context.automation]

- Platforms in use + system of record: n8n (workflows, system of record for their own logic); Supabase (system of record
  for campaigns, queue, connections, billing); GoHighLevel (contacts and conversations of clients that use it; sends today's
  WhatsApp campaign messages through GHL workflows); Meta WhatsApp Business Platform (templates, numbers, message status);
  OpenWA gateway (unofficial WhatsApp sessions); Retell and ElevenLabs (voice agents); Stripe (payments)
- Accounts / instances -> MCP server names (one per account; never substitute another):
  n8n `automation-webwisesolutions-eu` (https://automation.webwisesolutions.eu, hosts the production campaign scheduler
  `WBpaPtEfmU4glist` "Campaign Scheduler - Dummy Config") and `n8n-webwisesolutions-eu` (https://n8n.webwisesolutions.eu,
  default selection) -> server `n8n-mcp`, always pass `instance`; Supabase project `rtsflvbigkwgxrballvq` -> server `supabase`;
  GHL and Retell -> one server per client account (`ghl-<client>`, `retell-<client>`); Vercel -> server `vercel`.
  Meta app: no MCP server; the Meta app is shared with the zenith-book product, whose backend owns the app-level webhook URL
- Environments and test-resource policy (designated test numbers, sandbox accounts): NEEDS CLARIFICATION — no test number,
  test WABA or sandbox tenant recorded; every connected number belongs to a real business
- Publish policy (agent | human): human (default until stated otherwise)
- Timezone / locale / phone country: Europe/Rome, it-IT, +39 (mobile numbers start with `+39 3`)
- Change-record locations (decisions, issues, changelog): `specs/<type>/<slug>/` for decisions; git history for code;
  live changes in `specs/<type>/<slug>/live-changes.md` of the feature that needs them
- Docs routing (task -> file to read): WhatsApp Cloud -> `src/app/lib/whatsappCloud/` and the reference implementation in
  the sibling repo `zenith-book` (`src/lib/whatsapp-cloud/`, `specs/features/whatsapp-*`); campaigns -> the two campaign
  migrations and `src/app/api/campaigns/process/route.ts`; OpenWA agent -> `src/app/api/whatsapp/route.ts`
- Known platform constraints: Vercel functions stop at 60 s; n8n keeps executions about two days; the n8n scheduler writes
  Supabase directly with a service_role key in its nodes; coexistence unlinks the number's companion devices, so an OpenWA
  session on the same number drops; last campaign contact sent to GHL on 2026-08-27 although the scheduler still runs
  every 10 minutes (cause not investigated)
