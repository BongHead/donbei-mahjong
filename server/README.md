# server

NestJS 12 game server, written as native ESM. See the root [README](../README.md) for how to run it, and
[docs/ARCHITECTURE.md §5](../docs/ARCHITECTURE.md#5-server) for its structure.

- Source is in `app/`. Imports use the `@app/*` and `@common/*` aliases and end in `.js`.
- All routes are under `/api`, for example `GET /api/health`.
