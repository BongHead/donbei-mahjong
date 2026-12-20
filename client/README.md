# client

Angular 21 web client: standalone components, signals, zoneless. See the root [README](../README.md) for how to run it, and
[docs/ARCHITECTURE.md §6](../docs/ARCHITECTURE.md#6-client) for its structure.

- Source is in `src/app/`, split into `core/` (app-wide services), `features/` (one folder per page) and `shared/`.
- Imports use the `@app/*` and `@common/*` aliases.
- The client never decides whether a move is legal. It shows the `legalActions` the server sends.
