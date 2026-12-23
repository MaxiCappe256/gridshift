# Weekly appointments API

All routes require an active administrator's signed bearer token and run on Node.js.
Responses are uncached. Existing clients and payments are never rewritten.

- `GET /api/appointments`: `{ data: Appointment[], total }`.
- `GET /api/appointments/:id`: one appointment or 404.
- `POST /api/appointments`: `{ day, hour, clientId }`; creates or joins the weekly
  day/time group, returning it with status 201. Repeated membership returns 400.
- `PATCH /api/appointments/:id`: optional `day`, `hour`, `addClientId`,
  `removeClientId`. Occupied moves and duplicate members return 400; missing
  added clients return 404. Addition precedes removal, preserving legacy behavior.
- `DELETE /api/appointments/:id`: deletes the slot and its joins, returning plain
  text `Turno eliminado correctamente`; clients and payment history survive.

Appointments contain `{ id, day, hour, clients }`, with scalar client records and
`hour` serialized as `HH:mm:ss`, never a timestamp. All seven Spanish weekday enum
values are accepted. Inputs accept `HH:mm` and `HH:mm:ss`; invalid days, clock
times and IDs return 400. PATCH retains numeric-string membership IDs and null
optional fields. Unknown properties are stripped. Empty groups remain available.

Mutations use one transaction and a transaction-scoped schedule table write lock.
This intentionally serializes short schedule writes, including absent-slot creation,
while ordinary reads remain concurrent. The unique day/time and membership keys
remain database invariants. A rejected combined move/membership edit rolls back
all changes. Existing Nest error messages retain their string/array distinctions.

Run `node --conditions=react-server --import tsx tests/appointments.test.ts` in
`frontnend` for isolated Prisma/PGlite public-handler checks.
