# Plans API

All routes run on Node.js, require a signed bearer token for an active administrator,
and return uncached JSON using the existing `{ statusCode, error, message }` errors.

| Route | Request | Response |
| --- | --- | --- |
| `GET /api/plans` | None | Plans ordered by ID, with `clientCount` |
| `GET /api/plans/:id` | Positive PostgreSQL integer ID | Plan, or 404 |
| `POST /api/plans` | `name`, `code`, positive integer `price`, optional `description` | Created plan (201) |
| `PATCH /api/plans/:id` | Optional `name`, `price`, `description`, `updateExistingClients` | Updated plan and `updatedClientsCount` |

Unknown body properties are stripped, matching the Nest whitelist. Codes cannot be
changed by PATCH. Names have 2–60 characters; codes have 2–40. Description may be
cleared with `null`. Malformed input returns 400; storage failures are redacted 500s.

Counts and propagation deliberately use **amount**, not a plan relationship: two
plans with the same price count the same clients. A changed price updates every
client at the old amount unless `updateExistingClients` is false (or legacy null).
The default is true. A metadata-only edit or unchanged price updates no clients.
The plan write and propagation commit together; same-plan changes lock the plan
before reading its old price. Payments, including unpaid historical balances,
are never rewritten. Reads never seed or modify existing custom catalogs; default
catalog initialization belongs to the database migration.

Run `node --conditions=react-server --import tsx tests/plans.test.ts` from
`frontnend` for handler-level tests against real Prisma and isolated PGlite.
