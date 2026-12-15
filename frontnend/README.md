# Gridshift

## Local authentication API

Install with `npm ci` including development dependencies for Prisma generation.
Set server-only `JWT_SECRET` (a high-entropy secret), `DATABASE_URL` (direct)
and `DATABASE_URL_POOLED` (application pool). Never expose these through
`NEXT_PUBLIC_*`. The local database must already have the schema and a test
account with a bcrypt password. Do not apply the baseline to an existing database.

`POST /api/auth/login` accepts JSON with `email` and `password`. A successful
response (201) contains the user profile and a one-day bearer token. Invalid
input returns 400; rejected credentials and inactive accounts return 401.
Administrative handlers must use `withAdmin` to check the current account
and roles, not trust a role stored by the browser. The Axios client sends
requests to the same-origin `/api` routes; `NEXT_PUBLIC_API_URL` is unused.

Run `npm run test:api` for route tests using a temporary in-memory PostgreSQL
instance on loopback. Run `npm run test:db` to check migrations separately.
Neither requires a deployed database or real credentials.

## Deployment and data cutover

This branch is not a production migration. Provision Prisma Postgres through
Vercel and attach it to the Next.js project rooted at `frontnend/`. Keep
`JWT_SECRET`, `CRON_SECRET`, `DATABASE_URL` and `DATABASE_URL_POOLED`
server-only. Use the direct database URL for migrations and the pooled URL for
application requests. Build with development dependencies so `prisma generate`
can run; do not use production-only `npm ci --omit=dev` with the current
`postinstall` script.

Before any cutover, back up the existing PostgreSQL database and restore it
into an isolated database. Compare its actual tables, enum, defaults, indexes,
foreign keys, sequences and rows with the Prisma schema. The committed
`0_init` migration is for an **empty database**; never apply it directly to
the existing database. Baseline the restored existing schema only after
comparison, then test any required additive migrations on that copy. Inspect
and reconcile duplicate monthly charges before adding a uniqueness constraint.
The current application enforces idempotency only through the cron's
transaction-scoped table lock and existing-record check.

Compare old and new HTTP responses and database effects against the isolated
copy. Test real PostgreSQL concurrency separately from PGlite. Configure the
Vercel project root as `frontnend/`, test a preview deployment and its Cron
authorization, then disable the Nest scheduler **before** enabling Vercel Cron.
Never let both schedulers bill the same month. Switch traffic only after the
preview, data checks and a documented rollback point pass. Keep the old
database backup and deployment available until the new system is observed
through a complete billing cycle. No deployment or data migration is implied
by this branch.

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
