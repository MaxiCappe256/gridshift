# Payments API

Both endpoints require a signed JWT for an active administrator, including the formerly unguarded legacy payment endpoints. Responses use `Cache-Control: no-store`.

- `GET /api/payments/dashboard/debts?page=1&limit=10&term=` returns `totalAmount`, `totalDebtors`, `debtorsDetail`, `totalPages`, and `currentPage`. Global totals include all unpaid payments, regardless of the optional case-insensitive name/surname filter. Only detail rows and page count are filtered. Rows are ordered by year and month descending. Pagination retains legacy numeric normalization, default limit 10 and maximum limit 100; no-match results have at least one page. Base `amount` remains a two-decimal string; `amountWithInterest` and `totalAmount` are numbers. Embedded clients retain their stored fields; internal `clientId` is not exposed. Unlinked unpaid payments remain in global totals and unfiltered details, with `client: null`.
- `PATCH /api/payments/:id/pay` atomically changes an unpaid UUID payment to paid, records the winning timestamp and returns stored payment fields (no client relation/FK). Base amounts and unrelated payments are unchanged. Missing payments return 404 `Payment not found`; already-paid payments return 400 `Payments is true`; malformed UUIDs return 400.

`BUSINESS_TIME_ZONE` defaults to `America/Argentina/Buenos_Aires`. Invalid configured zones fail closed instead of using the host timezone. `calendar.ts` exports `businessDate(now?, timeZone?)` for shared billing calendar boundaries and `calculateCurrentAmount(baseAmount, now?)` for current surcharges: unchanged through day 15, individually rounded 10% on days 16–21, and individually rounded 15% from day 22. This follows the current business day, not the payment's original month. Reading the dashboard never persists surcharges. Cron is implemented separately.

Run `node --conditions=react-server --import tsx tests/payments.test.ts` against the isolated local PostgreSQL-compatible database.
The PGlite test adapter uses one pooled connection because its PostgreSQL wire emulator shares a single database session. Concurrent handler tests prove duplicate settlement rejection and timestamp preservation under this serialized adapter; independent multi-session PostgreSQL contention verification remains an integration check.
# Scheduled monthly debts

Vercel invokes `GET /api/cron/monthly-debts` daily at 03:00 UTC.
The handler creates debts only when it is day one in the configured business
timezone. This covers timezones where UTC day one precedes the local day one
without billing clients who sign up later in the month.
Set `CRON_SECRET` in
Vercel; the handler requires its bearer header. The job checks the current
business month and creates only missing client charges. Repeated first-day
invocations are safe; a failed invocation is not retried by Vercel automatically.

Existing duplicate client/month/year charges produce 409 and **no writes**.
Reconcile such records on a backed-up database before enforcing a unique
constraint. Do not turn on this cron while the Nest scheduler is active.
Vercel does not retry a failed invocation automatically; monitor function logs.
