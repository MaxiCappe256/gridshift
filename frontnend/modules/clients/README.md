# Clients API

All routes require a valid JWT for an active administrator and use `Cache-Control: no-store`.

- `GET /api/clients`: `{ data, total }`, ordered by name ascending. Each client includes the number of unpaid payments as `debtCount`. As in Nest, query parameters are ignored: the existing UI filters this complete list locally; no server pagination is introduced.
- `POST /api/clients`: creates a client and returns its stored fields with status 201. Required: `name`, `surname` (3–50 characters), integer `planAmount`. Optional: nullable integer `age`, nullable `phone` (at most 20 characters), and nullable boolean `paid`. The legacy `paid` DTO field is validated but not persisted, because the existing table has no such column.
- `GET /api/clients/:id`: returns stored client fields without debt counts or relations.
- `PATCH /api/clients/:id`: accepts partial create fields; preserves unspecified values, IDs, creation dates and payment history. Unknown properties are stripped.
- `DELETE /api/clients/:id`: transactionally unlinks appointments, then deletes the client and cascades payments. Appointment groups and other members remain. Returns `{ message: "Cliente eliminado correctamente" }`.

Unknown clients return 404 with `message: ["El cliente no existe"]`. Invalid JSON, field types, database integer bounds and non-integer IDs return 400. The membership foreign key remains `NO ACTION`: direct database deletion of a linked client is still rejected. No schema or production records are changed by this module's installation.

Run the isolated PostgreSQL-compatible API tests:
`node --conditions=react-server --import tsx tests/clients.test.ts`.
