# Integrated application

## Fast local rehearsal

From the repository root run `npm run dev:demo`, then open http://127.0.0.1:5173.
Sign in with `coordinator@example.test`, `operator@example.test` or `reviewer@example.test`; password `demo-only`.

This is an explicitly synthetic, loopback-only environment. It uses all migrations, native PostgreSQL, restricted runtime credentials, real API transactions and locally signed ES256 identities. It does not contact hosted Supabase or write hosted data. Each start creates a fresh disposable database; stopping the process discards the operational session. It is a rehearsal, not durable hosting. The synthetic auth endpoints and signing key exist only in scripts/demo-server.ts; production builds disable the demo login path.

1. Coordinator: Data Intake -> paste/upload CSVs -> Review validated draft.
2. Studio: review the imported stock source and observation time, confirm the observed facts, then save confirmed inputs.
3. Review the refreshed allocation and intervention comparisons, then Commit Plan with a reason.
4. Record Waybill: choose an actual reservation and dispatch quantity.
5. Operator: select the existing shipment and report receipt/collection/loss/in-transit facts.
6. Reviewer: inspect shipment evidence, explain discrepancies and update review status.
7. Audit Trail: replay the recorded decision and download server-generated CSV/printable HTML.

New centers require an explicit assigned region, demand and capacity. Their drafts are persisted with the same confirmed-input workflow. Hypothetical stock never becomes confirmed merely by accepting a plan. Unknown reports remain unknown. Conflicting reports are retained for review. Connection retries retain their request keys while the page remains open; a full reload after an uncertain write requires inspecting current server state before repeating it.

## Real Supabase / Worker configuration

- Provision users, memberships, organizations, periods and operator assignments using the admin migration/setup process in backend-handoff.md.
- Copy apps/web/.env.example to ignored apps/web/.env.local; configure the public Supabase project URL and publishable/anon key. No database password belongs in VITE_* variables.
- Configure the API's ignored .dev.vars or deployed Worker secrets with SUPABASE_URL and the restricted runtime DATABASE_URL. Apply all migrations through the migration connection, not the runtime role.
- Run `npm run dev:api` and `npm run dev` for ordinary local development against that configured backend. Vite proxies /api to 127.0.0.1:8787; production uses same-origin /api/v1. Leave VITE_API_URL empty unless separately configuring an API origin and its CORS policy.
- Sign in with real staff email/password and organization UUID. Role and available periods come from authenticated GET /api/v1/session; the application never trusts a browser-selected role.
- Use an isolated simulated period to verify import, acceptance, duplicate retries, scoped operator reports and export on the hosted stack before submission claims about live behavior.

No hosted credentials were available for this integration. No production deployment or hosted schema mutation was performed.

## Verification

- `npm test`, `npm run test:backend`, `npm run typecheck`, `npm run build`.
- `npm run test:browser`: headless Microsoft Edge on Windows. Starts dev:demo when absent; otherwise reuses that explicitly synthetic server. Browser campaigns create fresh periods and generated quantities. On systems without Edge, change the Playwright channel to an installed Chromium browser.
- Browser workflow covers generated CSV import, explicit input confirmation, accepted plan, lost-response retry without duplicate receipt, dispatch, operator receipts/collections, reviewer updates, exact replay/export, reload persistence, new-center persistence and mobile login.
- Artifacts: ignored test-results/ (including integrated-app.png). Browser tests use local synthetic signing, not the hosted Supabase Auth service.
- OpenAPI: `npm run docs:api`; generated docs/openapi.yaml includes the session and workspace contracts. Workspace lists are bounded to 100 periods, centers and receipts, plus 1,000 reservations. Shipment summaries load in pages of 25, with details loaded on selection. Reconciliation totals cover the whole period within the signed-in reader’s center scope. The reservation summary endpoint supports paging through older reservations.
