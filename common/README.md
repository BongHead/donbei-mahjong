# common

Types, enums, and constants shared by `client/` and `server/`. **Only shared declarations go here: no logic.**

- Both apps import from here with the `@common/*` alias.
    - Server (native ESM): add the `.js` extension, for example `import { TILE_COUNT } from '@common/tiles/tile.js'`.
    - Client (bundled): leave the extension off, for example `import { Tile } from '@common/tiles/tile'`.
- Files in this folder import each other by relative path, ending in `.js`. Use `import type` for imports that are only types.
- `package.json` only marks this folder as ESM. It has no dependencies and nothing to install.
- Game rules belong in `server/app/game/engine/`, not here. The client must never decide whether a move is legal.
