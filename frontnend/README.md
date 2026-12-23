# Gridshift

## Local authentication API

Install with `npm ci` including development dependencies for Prisma generation.
Set server-only `JWT_SECRET` (a high-entropy secret), `DATABASE_URL` (direct)
and `DATABASE_URL_POOLED` (application pool). Never expose these through
`NEXT_PUBLIC_*`. Apply migrations to a new, empty database. Then set
`GRIDSHIFT_ADMIN_EMAIL` and `GRIDSHIFT_ADMIN_NAME` locally and run
`npm run admin:create`; enter a unique password with at least 12 characters
and at most 72 UTF-8 bytes at the hidden terminal prompt. The command accepts
no additional arguments and refuses to run when any user already exists. It
requires the direct
`DATABASE_URL`, never a production seed or browser-accessible registration
route. Do not apply the baseline to an existing database.

`POST /api/auth/login` accepts JSON with `email` and `password`. A successful
response (201) contains the user profile and a one-day bearer token. Invalid
input returns 400; rejected credentials and inactive accounts return 401.
Administrative handlers must use `withAdmin` to check the current account
and roles, not trust a role stored by the browser. The Axios client sends
requests to the same-origin `/api` routes; `NEXT_PUBLIC_API_URL` is unused.

Run `npm run test:api` for route tests using a temporary in-memory PostgreSQL
instance on loopback. Run `npm run test:db` to check migrations separately.
Neither requires a deployed database or real credentials.

For a one-time real PostgreSQL integration check, provision a disposable local
PostgreSQL 17 database named `gridshift_t11` on `127.0.0.1`, set its direct
`DATABASE_URL`, apply `npx prisma migrate deploy`, then run
`npm run test:postgres`. The test refuses other hosts or database names and
requires an empty migrated database. It exercises concurrent administrator
bootstrap, login, client and appointment creation, concurrent monthly billing,
and payment settlement. Discard the test database afterward; never point this
command at production or Railway.

## Deployment and data cutover

**Current state:** the isolated PostgreSQL tests and Vercel Preview login,
client, appointment, billing and settlement flows passed. Preview uses its own
Prisma Postgres database. A separate Production Prisma Postgres Free resource
has been connected only to Production; `0_init` and `1_default_plans` were
applied, and Production has a new `JWT_SECRET`. One active Production
administrator was created interactively and verified. `CRON_SECRET` is set and
the cron route was verified. Deployment `dpl_J2Fc7DyFL8f34CnAJZUvTtHgiq11` is Ready and aliased to
`https://aphild.vercel.app`; an authenticated Production application smoke test
passed for administrator login, the debt dashboard, client list, client
creation and the empty appointment agenda. One client was created manually in
Production and its persistence was verified without reading personal fields.
Appointment changes and settlement have not yet been exercised in Production.
The user will enter the remaining real clients after technical cutover work is
complete; do not create artificial Production records for smoke tests.
The local NestJS source is retired, and the user reports the Railway service is
offline for non-payment; do not reactivate it. Railway retirement requires
separate authorization.

1. **Prepare an isolated Production database (completed).** Keep the Vercel
   project root at `frontnend/`. The new Prisma Postgres database is separate
   from Preview and its variables are scoped to Production. Keep `JWT_SECRET`,
   `CRON_SECRET`, `DATABASE_URL` and `DATABASE_URL_POOLED` server-only. A new
   Production `JWT_SECRET` is configured; `CRON_SECRET` was set at
   the scheduler step below. Use the direct database URL for migrations and the
   pooled URL for application requests. Build with development dependencies so
   `prisma generate` can run; do not use production-only `npm ci --omit=dev`
   with the current `postinstall` script.
2. **Initialize, without importing Railway data (completed).** The
   committed `0_init` and `1_default_plans` migrations were applied only to the
   new Production database; migration status is current and two default plans
   were verified. No Railway records were imported. The first administrator was
   created with `npm run admin:create` and a hidden password prompt; a read-only
   query confirmed exactly one active administrator. Never point migrations at
   the Railway or Preview database or run the administrator bootstrap again.
   Do not use the development seed on Production or store passwords in an
   argument, environment file or transcript.
3. **Validate the release and then Production (partially verified).** Preview
   login, client, appointment, debt and settlement flows were validated before
   promotion. Production administrator login returned HTTP 201 and the debt
   dashboard, client-list and empty appointment-agenda APIs returned HTTP 200
   on the new deployment. The first manual client creation returned HTTP 201
   and a read-only count confirmed one persisted client. Verify appointment
   changes and settlement before relying on them with real data. Confirm the
   intended database and same-origin `/api` throughout. Re-enter the small
   client catalog and required appointments manually after the technical
   cutover is complete. Check plan prices before creating real debts. The
   initial Production prices were
   confirmed as 25000 for `basico` and 50000 for `pro`. The old accounts, IDs,
   password hashes, appointments and payment history are not transferred. Do
   not claim that historical payments are preserved.
4. **Cut over the scheduler separately (completed).** `vercel.json` requests `/api/cron/monthly-debts`
   daily at `0 3 * * *` (03:00 UTC); the handler creates debts only on the first
   day in `BUSINESS_TIME_ZONE` (default `America/Argentina/Buenos_Aires`).
   Vercel Cron runs on Production, not Preview.
   Without `CRON_SECRET`, this route returns 401 and writes nothing. Confirm the
   deployed Railway Nest scheduler is stopped before setting Production
   `CRON_SECRET`; changing that variable requires a new deployment for Cron to
   use it. Verify the authenticated route and first-day/idempotency behavior
   before relying on automated billing. If Railway cannot be stopped or its
   state cannot be confirmed, keep Vercel billing disabled: two schedulers must
   never bill the same month.
5. **Rollback is not data recovery.** Keep the prior Vercel deployment and
   Railway service available until Production is verified, if they remain
   accessible. Before reverting, confirm which deployment and scheduler will
   actually run; an older deployment may still carry its original Cron secret.
   Ensure only one scheduler can bill. Reverting traffic does not synchronize
   records created in the new Prisma Postgres database. With no Railway backup
   or data import, manually entered records and new payments require separate
   reconciliation; do not describe rollback as lossless.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
