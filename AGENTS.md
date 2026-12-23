# Agent entry point

Read [the agent handoff](docs/agent/README.md) before changing this repository.
The canonical feature specification, task list and session log are together in
[`odd/tasks/next-prisma-postgres.md`](odd/tasks/next-prisma-postgres.md). Keep
that document current; do not create a second mutable copy of its requirements.

Production and Railway are remote systems. Do not access or change them without
the user's explicit authorization for the destination, operation and session.
Production `CRON_SECRET` is set, so do not reactivate the old Railway scheduler. Do not create more real or test Production client records before the
user says technical cutover work is complete. Do not use `vercel curl`: it
previously created a persistent deployment-protection bypass secret.

Use Conventional Commits without AI attribution. Do not push, open a PR or merge
without explicit user authorization.
