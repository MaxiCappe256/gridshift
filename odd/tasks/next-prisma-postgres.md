# Gridshift — Next.js and Prisma Postgres
Branch: feat/next-prisma-postgres from 398da6bc50bb81b69ce254684e519dda81f6a956. Delivery: feature-branch-chain; local slices only (~4,000 authored additions + deletions, excluding generated files).
Runners: existing backend Jest/Supertest, then Next.js typecheck, lint, build and HTTP contract tests with isolated PostgreSQL. No production access.

## Specs
- S1. "creas una nueva rama para no tocar la estable?" Keep main unchanged. No publishing, merging, or remote access.
- S2. "quiero migrar el backend de nestjs a next.js + psirma" / "si, quiero con prisma postgres." Use the existing Next.js App Router and add server-only Prisma ORM with Prisma Postgres, preserving PostgreSQL records, IDs, relationships, hashes and history. Inspect the real schema only on an authorized copy; never reset it.
- S3. "mas todos los demas que me pasaste" Characterize current contracts; retain JWT, bcrypt, active account and administrator checks; protect payments. Validate HTTP inputs with Zod.
- S4. Keep plan counts and transactional price propagation by old amount without rewriting historical payments. Preserve client filtering, pagination, debt counts and deletion effects.
- S5. Preserve grouped weekly slots, membership, collision rules and serialized times.
- S6. Preserve debt summaries, detail filters, pagination, surcharges and settlement. Replace the in-process scheduler with authenticated, duplicate-safe Vercel Cron. Check duplicates before applying uniqueness. Verify repeated runs and calendar boundaries.
- S7. "quiero tener todo en vercel y listo." Keep React Query, Axios and existing UI, route traffic to same-origin /api. Compare old and new behavior before retiring NestJS and TypeORM. Document deployment, database migration and rollback. No remote deployment or cutover under current authorization.

## Tasks
- T1 S1 | inline, Git and setup | 459da3e verified: feat/next-prisma-postgres, main at 398da6b, 12-task log read back; mirror blocked | Create branch and record scope.
- T2 S3–S6 | inline, one baseline contract suite | 459da3e, 12 passing | Characterize Nest over HTTP using isolated fixtures.
- T3 S2 | inline, schema prerequisite | a4e4536, local checks and independent verification passed | Map schema, configure Prisma, baseline and check migrations.
- T4 S3 | inline, shared auth prerequisite | 78f7cfb, 6 auth tests and independent verification passed | Auth, role checks, errors and validation.
- T5 S4 | parallel unit, plans surface | 6770d18 approved | Plans and price propagation.
- T6 S4 | parallel unit, clients surface | d282218 approved | Clients and debts.
- T7 S5 | parallel unit, appointments surface | 09c64c1 + d79c7a2 reviewed and approved | Weekly groups.
- T8 S6 | parallel unit, payments surface | d4e1cfa reviewed and approved | Dashboard and settlement.
- T9 S6 | inline, depends on payments | fa678d3 + 20b1299 reviewed and approved | Secure scheduled billing.
- T10 S7 | inline, shared integration | 37 API tests and Next build passed; commit pending | Connect web client.
- T11 S2–S7 | inline integration, independent high-risk verification | pending | Compare behavior, check build, then remove legacy runtime.
- T12 S7 | inline, documentation | pending | Document deployment, recovery, preview and cutover gates.

## Log
- L1. "quiero migrar el backend de nestjs a next.js + psirma para que viva todo en un mismo repositorio, me recomendas hacerlo todo de 0 o migrarlo? analiza el repositorio completo y brindame una solucion sin tocar codigo."
- L2. 2026-12-14: "si te autorizo, pero no me entendiste, quiero migrarlo para no subir el backend a railway y el frontend a vercel, quiero tener todo en vercel y listo."
- L3. 2026-12-14: "porque neon? si en vercel se puede desplegar postgres?"
- L4. 2026-12-14: "si, quiero con prisma postgres. cuando establezcas ese cambio mas todos los demas que me pasaste, empezamos con la implementacion, creas una nueva rama para no tocar la estable?"
- L5. 2026-12-14: "Implement the plan."
- L6. Local branch verified; clean starting point. Existing backend sources alone total 1,719 lines. Review mode on globally. Engram mirror pending: unknown_project.
- L7. 2026-12-14: "ok, vamos con la primera." Tracker: feat/next-prisma-postgres; child branches will build on their immediate predecessor. No remote PR or merge. Slice 01 = T1–T2; 02 = T3; 03 = T4; 04–09 = T5–T10 respectively; 10 = T11; 11 = T12.
- L8. T2 feat/gridshift-01-contracts: npm test -- --runInBand --no-cache initially failed on unresolved src alias. After Jest mapping and repository fixtures: 1 cron test + 11 npm run test:e2e -- --runInBand --no-cache cases passed. Characterization only, no production behavior changes. Database effects still require integration checks. Risk: none.
- L9. 459da3e: 349 authored changes, medium under_budget. T3 feat/gridshift-02-prisma: TypeORM metadata confirms appointment_clients_clients(appointmentId,clientsId), client FK NO ACTION. Database test failed with missing migrations, then passed in PGlite; Prisma validate/generate, TypeScript and targeted ESLint clean. No external database. Risk: items 1 and 5 (schema baseline and dependencies).
- L10. T3: isolated verification passed for custom catalogs, hashes, payment history, rejected writes and IDs. Parent reran node tests/schema.test.mjs successfully. Existing production database adoption remains gated on an authorized copy. Scratch removed.
- L11. 2026-12-14: "2" interrupted, then "1". Review of 459da3e granted, approved and acknowledged. Non-blocking R3-001/R3-002: in T8 verify filtered pagination with two matching and one nonmatching debtor, and verify the actual persisted payment ID, status and date from a fresh read.
- L12. 2026-12-14: "1". a4e4536 reviewed (escalated data risk, medium consent), approved and acknowledged. 286 non-lockfile changes; 635 cumulative. Follow-ups: T12 include devDependencies when generating; T6 test blocked client deletion; T5 test existing plan catalog. T4 feat/gridshift-03-auth: npm run test:api RED (missing handler), then 6/6 passed with loopback PostgreSQL and Prisma. Schema test, tsc and targeted ESLint passed. Risk: items 2 and 5 (authentication, dependencies).
- L13. T4 verification: independent isolated probes passed; rejected login, inactive accounts and revoked roles preserved all tables. Kept sequential snapshots and denied-callback assertions in tests; 6/6, typecheck and targeted lint passed again. No full build or external database yet.
- L14. 2026-12-14: "1". T4 high-risk review granted, four lenses approved and acknowledged. 325 non-lockfile changes, 960 cumulative. Non-blocking follow-ups: server-side diagnostics, separate revocation account, assert denied callbacks on invalid tokens. Created feat/gridshift-04-plans. T5–T8 writer model gpt-6.1-luna unavailable; prior substitution only covered exploration.
- L15. 2026-12-15: "si" — gpt-6.1-sol authorized for remaining migration workers. T5/T6 and T7/T8 are paired independent domain units with disjoint code and tests, parent owns all Git actions.
- L16. T5/T6: both RED missing routes then 7 plan and 6 client cases passed. Fixed groupBy inference and test typing. Combined 19 API tests, schema test, tsc and scoped ESLint passed. Independent verification confirmed rejected requests preserve all tables and forced failures roll back writes. True concurrent sessions untested. T5 risk 1,4; T6 risk 1. T6 stays outside T5 commit.
- L17. 2026-12-15: "1". T5 6770d18, 320 changes (1,280 cumulative), high data risk, review granted/approved and acknowledged. Follow-ups: concurrent reads may see mixed catalog/count snapshots; test simultaneous updates and unchanged price with matching clients. T6 isolated on feat/gridshift-05-clients.
- L18. T6 verification complete: 6 client cases and independent probes passed. Membership unlink and cascade rollback tested in isolation. Risk: item 1.
- L19. 2026-12-15: "1". T6 d282218, 310 changes (1590 cumulative), high data risk. Review granted, approved and acknowledged. Non-blocking advisories: concurrent delete during update may yield 500 instead of 404; make linked-deletion test self-contained. Starting T7 and T8.
- L20. T7/T8 RED missing routes, GREEN 7 tests each. API 33/33, schema, typecheck, lint and independent checks passed, parent rechecked appointments. Independent probes verified rollback, revoked access and same-month debt identity. T7 risk 1,4 schedule writes serialized. T8 risk 1,2,4: protected settlement. PGlite tests use one connection due to multiplexing limits, not real multi-session proof. Business clock defaults to America/Argentina/Buenos_Aires, configurable via BUSINESS_TIME_ZONE.
- L21. T7 review identified zero/blank member IDs silently bypassing membership changes. RED reproduced 200 instead of 400; d79c7a2 rejects invalid IDs and proves no partial move. Targeted validation approved and acknowledged. T8 API suite 33/33, typecheck, lint and independent verification passed; no production data used.
- L22. d4e1cfa moved protected dashboard/settlement to Next.js; 33 API tests, typecheck and lint passed; risk items 1,2,4. High-risk review granted, approved and acknowledged. Advisories: fractional pagination below one, large unpaid scans, same-period tie ordering, order-dependent orphan test.
- L23. T9 cron: initial daily catch-up altered mid-month signup billing. Independent verifier reproduced the policy regression. Corrected to monthly UTC 03:00 on day one plus business-day guard; recheck confirmed no March charge for March 15 signup and April charge on April 1. Three initial cron tests plus month-policy test passed; 37 total API tests, typecheck and lint passed. No unique constraint or external DB mutation. Risk items 1,2,4; live concurrency and production cutover still pending.
- L24. T9 review found that a monthly UTC schedule misses the first local day in western business timezones. Corrected schedule to daily UTC 03:00 while preserving the first-local-day guard; targeted validation approved and acknowledged. T10 moved Axios to same-origin /api and removed obsolete URL debug output; 37 API tests, typecheck, lint and Next build passed. Risk: none for T10.
