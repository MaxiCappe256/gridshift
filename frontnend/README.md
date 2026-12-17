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

This branch has been tested with a separate Prisma Postgres Preview database;
it does not change Production. The local NestJS source has been retired, but
the existing Railway deployment remains live as a rollback option. Attach a
separate production Prisma Postgres database to the Next.js project rooted at
`frontnend/` only during the authorized cutover. Keep
`JWT_SECRET`, `CRON_SECRET`, `DATABASE_URL` and `DATABASE_URL_POOLED`
server-only. Use the direct database URL for migrations and the pooled URL for
application requests. Build with development dependencies so `prisma generate`
can run; do not use production-only `npm ci --omit=dev` with the current
`postinstall` script.

The agreed cutover uses a **new, empty Prisma Postgres database**. Do not
connect the committed `0_init` migration to the existing Railway database;
apply it only to the new database. Do not export, restore or migrate Railway
records. Existing accounts, clients, appointments and payment history will not
be available in the new system. Create the first administrator securely before
use with `npm run admin:create`, then enter the small client catalog manually.
Run the command in a secure terminal with the new database's direct URL; do
not put the administrator password in a command argument or environment file.
Do not use the development seed on a production database.

Test migrations, login, client entry, billing and real PostgreSQL concurrency
against an isolated fresh database, separately from PGlite. Configure the
Vercel project root as `frontnend/`, test a preview deployment and its Cron
authorization, then disable the Nest scheduler **before** enabling Vercel Cron.
Never let both schedulers bill the same month. Switch traffic only after the
preview and data checks pass. Leave the existing Railway installation untouched
until the new system is verified; it remains the rollback option while it is
available. Local source removal does not stop the deployed Railway scheduler.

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
