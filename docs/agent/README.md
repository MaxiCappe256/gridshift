# Gridshift agent handoff

Start here when continuing the NestJS-to-Next.js migration from another
computer. The [feature document](../../odd/tasks/next-prisma-postgres.md) is
the single source of truth for specifications (`## Specs`), work status
(`## Tasks`) and the chronological log (`## Log`). There are no separate
`spec.md` or `task.md` files to move or keep in sync.

## Current state

- Working branch: `feat/gridshift-10-validation`. The stable branch was not
  merged. The local NestJS source has been retired; the deployed Railway
  service was not changed.
- Vercel project: `maximiliano-cappelletti/aphild`, with project root
  `frontnend/`. Production deployment `dpl_L6Bs8bF5eoqVxWeirA21gm1zHFqV`
  is Ready at <https://aphild.vercel.app>.
- Prisma Postgres uses separate Preview and Production Free resources. The two
  Production migrations are current. Administrator login, debt dashboard,
  client creation/list and empty appointment agenda passed Production checks.
  Preview already covered appointment and payment mutations.
- Production `CRON_SECRET` is **unset**, so the new billing route rejects
  requests before creating debts. The state of the deployed Railway scheduler
  is unknown. Do not enable the Vercel Cron until Railway billing is confirmed
  stopped.
- The user will manually enter the remaining real clients **after** technical
  cutover work is complete. One client was already entered in Production;
  avoid reading or recording personal fields. Do not add test records there.

## Next action

Wait for the user's Railway scheduler status. If Railway is accessible, ask for
explicit authorization before any remote inspection or change there. The
[deployment runbook](../../frontnend/README.md#deployment-and-data-cutover)
explains the Cron gate and non-lossless rollback. Do not treat a Ready deployment
as proof that every Production mutation flow passed.

## Continue on a notebook

After this branch has been pushed to `origin`, fetch it and create a local
tracking branch:

```bash
git fetch origin
git switch --track origin/feat/gridshift-10-validation
```

Read this file and the feature document before changing code. Vercel CLI links,
credentials and environment values are not transferred by Git; authenticate
and obtain explicit authorization again before remote operations. Never commit
secrets or `.env` files.

## Code and checks

- [`frontnend/README.md`](../../frontnend/README.md): deployment and data
  cutover instructions.
- [`frontnend/prisma/`](../../frontnend/prisma/): schema and committed
  migrations.
- [`frontnend/tests/`](../../frontnend/tests/): API and database tests.
- From `frontnend/`, run `npm run test:db`, `npm run test:api` and
  `npx tsc --noEmit` for local regression checks. The real-PostgreSQL test
  requires a disposable local database; never point it at Production.
