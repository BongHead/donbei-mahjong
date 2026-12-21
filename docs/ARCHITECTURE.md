# Dongbei Mahjong — Architecture

The game rules are specified in [RULES.md](RULES.md). This document covers how the system
is built.

## 1. Goals and constraints

| Constraint | Consequence |
|---|---|
| **The server is authoritative** | All game logic lives in a pure TypeScript engine on the server. The client renders a per-player *view* and sends *intents*. It never decides whether a move is legal: the server sends the list of legal actions with every update. |
| **4 human players per table** | Lobbies have exactly 4 seats, and a game starts only when all 4 are filled and ready. The `Seat` abstraction leaves room for bots later. |
| **Optional database** | Every piece of stored data goes through repository interfaces. With `MONGODB_URI` set they're backed by MongoDB, otherwise by in-memory maps that a restart wipes. |
| **Accounts, friends, lobby browser** | REST for request/response data. Socket.IO for anything real-time: presence, lobby updates, game. |
| **Same repo layout as LOG3900-102** | `client/` (Angular), `server/` (NestJS), `common/` (shared types only, no logic), root-level lint and format config. |
| **Rules will keep changing** | Each win condition and each fan is its own small module behind a common interface. Ambiguous rules are flags in `RuleConfig`. |

## 2. Repository layout

```
donbei-mahjong/
├── client/                     Angular app
├── server/                     NestJS app
├── common/                     Shared TS types, enums and event names (no logic)
├── docs/
│   ├── ARCHITECTURE.md
│   └── RULES.md
├── .editorconfig
├── .prettierrc.yaml            Same style as LOG3900-102 (4 spaces, single quotes, width 150)
├── .gitignore
├── README.md
└── workspace.code-workspace    Folders: root, client, server, common
```

Both apps resolve `@common/*` to `../common/*` through tsconfig `paths`, as in LOG3900-102.
Each app's own code uses the `@app/*` alias.

### Toolchain (as scaffolded)

| | Client | Server |
|---|---|---|
| Framework | Angular 21: standalone components, signals, zoneless | NestJS 12 |
| Module format | Bundled by the Angular builder (esbuild) | **Native ESM** (`"type": "module"`). Relative and alias imports end in `.js`. |
| Tests | Vitest (Angular `unit-test` builder) | Vitest (unit `*.spec.ts`, e2e `test/*.e2e-spec.ts`) |
| Lint | ESLint 9 + angular-eslint (`client/eslint.config.js`) | oxlint (`server/.oxlintrc.json`) |
| Aliases at runtime | Resolved by the bundler | The Nest CLI rewrites `@app`/`@common` to relative paths in `dist/` |

- `common/package.json` sets `"type": "module"` so the server compiles it as ESM.
- Angular 22 needs Node ≥ 24.15. Moving to it is a single `ng update` once Node is upgraded.
- The server build output keeps the repo layout: `dist/server/app/main.js` and `dist/common/…`.

## 3. System overview

```mermaid
flowchart LR
  subgraph Browser["Angular client (x4)"]
    UI[Pages and components] --> GS[GameStateStore<br/>signal of PlayerView]
    UI --> API[ApiService<br/>HTTP]
    UI --> SOCK[SocketService<br/>socket.io-client]
    SOCK --> GS
  end

  subgraph Server["NestJS server"]
    REST[REST controllers<br/>auth / users / friends / lobbies]
    GW[Socket.IO gateways<br/>presence / lobby / game]
    SVC[Domain services<br/>Auth, Friends, Presence, Lobby, GameManager]
    ENG[[Game engine<br/>pure TS, no Nest]]
    REPO[(Repositories: MongoDB or in memory<br/>Users, Sessions, Friends, Matches)]
    REST --> SVC
    GW --> SVC
    SVC --> ENG
    SVC --> REPO
  end

  API -- "HTTPS + Bearer token" --> REST
  SOCK -- "WebSocket, token in handshake" --> GW
```

## 4. `common/`: shared contracts

Only types, enums and constants. Same rule as in LOG3900-102: **no logic**.

```
common/
├── tiles/
│   ├── tile.ts                 TileKind (0..33), TileId (0..135), Suit enum, helpers' *types only*
│   └── tile-consts.ts          Kind tables (labels, glyph names) used for rendering
├── game/
│   ├── player-view.ts          PlayerView, OpponentView, MeldView, DiscardView
│   ├── actions.ts              PlayerAction (discriminated union), LegalAction
│   ├── game-events.ts          GameEvent union (for animations and the log)
│   ├── scoring.ts              HandResult, FanBreakdown, Payment
│   └── rule-config.ts          RuleConfig interface + DEFAULT_RULE_CONFIG constant
├── lobby/
│   ├── lobby.ts                LobbySummary, LobbyDetail, LobbyVisibility, SeatInfo
│   └── lobby-settings.ts       LobbySettings: hands, starting points, timers (null = no limit), house rules; limits
├── social/
│   ├── user.ts                 PublicUser, UserProfile, PresenceStatus
│   └── friends.ts              FriendRequest, FriendEntry
├── dto/                        Request/response body shapes for REST (interfaces)
└── socket-events/
    ├── presence-events.ts      enum PresenceEvents
    ├── lobby-events.ts         enum LobbyEvents
    └── game-events.ts          enum GameSocketEvents
```

### Key shared types

```ts
// Tiles: kind = what the tile is, id = which physical tile.
// The id lets drag-and-drop and animations follow a specific tile.
type TileKind = number; // 0-8 wan, 9-17 tiao, 18-26 bing, 27-30 winds E S W N, 31-33 dragons R G W
type TileId = number;   // 0..135, kind = Math.floor(id / 4)
interface Tile { id: TileId; kind: TileKind }

type PlayerAction =
  | { type: 'discard'; tileId: TileId }
  | { type: 'chi'; tileIds: [TileId, TileId] }       // the two tiles from your hand
  | { type: 'peng' }
  | { type: 'mingGang' }
  | { type: 'anGang'; kind: TileKind }
  | { type: 'buGang'; tileId: TileId }
  | { type: 'specialSet'; set: 'dragons' | 'winds' }
  | { type: 'hu' }
  | { type: 'pass' };

// The server sends this with every update. The client only displays or enables these.
type LegalAction =
  | { type: 'discard'; tileIds: TileId[] }
  | { type: 'chi'; options: [TileId, TileId][] }
  | { type: 'peng' | 'mingGang' | 'hu' | 'pass' }
  | { type: 'anGang'; kinds: TileKind[] }
  | { type: 'buGang'; tileIds: TileId[] }
  | { type: 'specialSet'; sets: ('dragons' | 'winds')[] };

interface PlayerView {
  gameId: string;
  version: number;              // goes up on every state change; the client drops stale ones
  phase: 'turn' | 'claimWindow' | 'robKongWindow' | 'handOver' | 'matchOver';
  handNumber: number;
  dealerSeat: Seat;
  mySeat: Seat;
  activeSeat: Seat;             // whose turn, or who discarded during a claim window
  deadline: number | null;      // epoch ms when the current timer runs out
  wallRemaining: number;
  myHand: Tile[];               // concealed tiles, in server order
  myDrawnTile: TileId | null;   // highlighted separately in the UI
  seats: Record<Seat, OpponentView>; // name, presence, concealedCount, melds, discards, score (this match), points (lobby)
  lastDiscard: { seat: Seat; tile: Tile } | null;
  legalActions: LegalAction[];  // empty when it's not your move
  lastResult: HandResult | null;
}
```

## 5. Server

### 5.1 Folder structure

The server is split into feature modules instead of one large `AppModule`.

```
server/app/
├── main.ts                             Loads server/.env, /api prefix, CORS
├── app.module.ts                       Imports the feature modules below
├── persistence/                        Storage; picks MongoDB or memory at startup (global module)
│   ├── models.ts                       User, Session, FriendRequestRecord, Friendship, MatchRecord
│   ├── repositories.ts                 Repository interfaces + injection tokens
│   ├── in-memory/                      One Map-backed implementation per repository
│   └── mongo/                          The same on MongoDB, plus the connection and indexes
├── auth/                               (global module)
│   ├── auth.controller.ts              POST /auth/register, /auth/login, /auth/logout, GET /auth/me
│   ├── auth.service.ts                 scrypt hashing, session tokens, SEED_USERS dev accounts
│   └── http-auth.guard.ts              Bearer token → request.user, @CurrentUser()
├── realtime/                           (global module)
│   ├── realtime.gateway.ts             Handshake auth middleware, user:{id} rooms, connect/disconnect
│   ├── realtime.service.ts             Holds the Socket.IO server; emitToUser/Room, joinRoom
│   └── app-events.ts                   Internal events (userConnected, statusChanged, gameEnded…)
├── social/
│   ├── friends.controller.ts/.service.ts   Requests, accept, decline, remove, list (+ live events)
│   ├── presence.service.ts             online / inLobby / inGame, pushed to friends
│   └── users.controller.ts             Search, profile, match history
├── lobby/
│   ├── lobby.controller.ts             GET /lobbies, /lobbies/current, /lobbies/:code
│   ├── lobby.gateway.ts                Create, join, leave, ready, kick, invite, bots, settings, start, watch list
│   ├── lobby-settings.ts               Validates settings, turns them into the engine's RuleConfig
│   └── lobby.service.ts                Lobby lifecycle, seats, bots, visibility, points, leaving and rejoining
├── game/
│   ├── game.gateway.ts                 game:action, game:resync, game:away, game:ready
│   ├── games.controller.ts             GET /games/current (rejoin after reload)
│   ├── game-manager.service.ts         gameId → GameSession, userId → gameId, saves matches + stats
│   ├── game-session.ts                 One running game: timers, claim-window timing, bot moves, broadcasting
│   ├── game-config.ts                  GameTiming + wall factory tokens (overridable in tests)
│   ├── bot/                            Pure TypeScript, like the engine
│   │   ├── bot-player.ts               chooseAction(PlayerView) → PlayerAction
│   │   └── hand-progress.ts            How far a hand is from a legal Dongbei win
│   └── engine/                         ← PURE TYPESCRIPT, no Nest imports
│       ├── tiles.ts, notation.ts, rng.ts, wall.ts, hand-analyzer.ts, melds.ts
│       ├── round-state.ts              RoundState types, dealing
│       ├── legal-actions.ts            What each seat can do right now (turn, claims, rob kong)
│       ├── round.ts                    applyAction, isClaimWindowDecided, settleClaims, timeoutAction
│       ├── match.ts                    Hands, dealer rotation, cumulative scores, HandResult
│       ├── projection.ts               MatchState → PlayerView for one seat (hides info), event filtering
│       ├── views.ts                    Meld/hand view conversions
│       ├── rules/                      requirements/ (R1–R4) and fan/ (one file per rule)
│       ├── scoring.ts                  Legal readings, legal waits, best reading → fan → payments
│       └── testing/                    Test-only builders (notation → hands / rounds), excluded from the build
└── shared/ws-response.ts               Turns handler results/errors into socket acks
```

### 5.2 Persistence

```ts
// persistence/repositories.ts
export interface UserRepository {
  create(data: NewUser): Promise<User>;
  findById(id: string): Promise<User | null>;
  findByUsername(username: string): Promise<User | null>;
  search(query: string, limit: number): Promise<User[]>;
  update(id: string, patch: Partial<User>): Promise<User>;
}
```

- Two implementations behave the same: `in-memory/` (default, used by tests) and `mongo/`
  (when `MONGODB_URI` is set). One test suite, `repositories.spec.ts`, runs against both.
- In MongoDB, a record's id is its `_id`. Usernames have a unique lower-case key. Session
  tokens are stored only as hashes, and MongoDB deletes expired sessions by itself.
- Nobody waits for the database in the middle of a game: matches are saved after the lobby has
  reopened. Work nobody waits for goes through `inBackground`, which logs failures instead of
  letting them stop the server.
- Stored records:
  - `User { id, username, displayName, passwordHash, passwordSalt, createdAt, stats }`
  - `Session { token, userId, expiresAt }`
  - `FriendRequest { id, fromUserId, toUserId, status, createdAt }`
  - `Friendship { userA, userB, since }`
  - `MatchRecord { id, players, finalScores, hands: HandResult[], endedAt }`
- Lobbies and live games are **runtime state**, not persisted. They stay in their services'
  memory and would stay there even with a database.
- Optional for development: a `SEED_USERS=true` env flag creates 4 test accounts on
  startup (in memory only, never in a database), so a full table can be tested quickly from 4 browser windows.

### 5.3 Auth

- **Register**: username (unique, 3–20 chars, `[a-zA-Z0-9_]`) and password (8+ chars). The
  password is hashed with `scrypt` and a random salt. No email for now.
- **Login**: returns an opaque random token (`crypto.randomBytes(32)`) stored in
  `SessionRepository` with an expiry. This is the same approach as LOG3900-102. It's easy
  to revoke. Without a database, a restart logs everyone out.
- **HTTP**: `Authorization: Bearer <token>` header, checked by `HttpAuthGuard`.
- **Socket**: `io(url, { auth: { token } })`. The handshake middleware rejects bad tokens
  before any gateway runs, and every socket handler gets a trusted `socket.data.user`.
- **Guest**: `POST /auth/guest` creates a temporary account (username `guest_<6 hex>`, name "Guest 1234"
  or a chosen nickname) with a random, unknowable password and a 24-hour session. Guests can create and join
  lobbies and play. They can't send friend requests, and they don't appear in search or as friend targets.
  Signing out deletes the account, and an hourly cleanup deletes guests whose session has expired; either way they
  leave their lobby and game first (a bot plays on). Finished matches stay in the other players' history. `POST /auth/upgrade` turns a guest into a regular account in place (same id, so
  stats, lobby and current game carry over; the token stays valid). Regular usernames can't start with `guest_`.
- One active game per user. Several tabs are allowed for browsing, but game updates go to
  every socket in the user's room.

### 5.4 Game engine

The engine is the core of the project and the part with the most tests. It is a set of
**pure functions over plain state objects**:

```ts
apply(state: RoundState, seat: Seat, action: PlayerAction, rules: RuleConfig): { state: RoundState; events: GameEvent[] }
legalActions(state: RoundState, seat: Seat, rules: RuleConfig): LegalAction[]
```

There are no timers, sockets or Nest dependencies inside. `GameSession` handles those.
Randomness comes in through an injected `Rng`, so tests can use a fixed, known wall.

#### Round state machine

```mermaid
stateDiagram-v2
  [*] --> Dealing
  Dealing --> Turn: dealer has 14 tiles
  Turn --> Turn: anGang / buGang / specialSet → replacement draw
  Turn --> RobKongWindow: buGang and allowRobKong
  RobKongWindow --> Turn: everyone passes → replacement draw
  RobKongWindow --> HandOver: rob-kong hu
  Turn --> HandOver: self-draw hu
  Turn --> ClaimWindow: discard
  ClaimWindow --> Turn: hu/gang/peng/chi resolved → claimer acts<br/>(gang: replacement draw first)
  ClaimWindow --> Turn: all pass → next seat draws
  ClaimWindow --> HandOver: hu claimed
  Turn --> HandOver: wall empty on draw (流局)
  HandOver --> Dealing: more hands to play
  HandOver --> MatchOver: last hand done
  MatchOver --> [*]
```

#### Claim resolution

1. After a discard, the engine works out which seats have any legal claim. Only those
   seats get `legalActions` (always including `pass`).
2. Each response is stored. The window closes as soon as no pending answer could beat the
   best claim received so far, or when the timer runs out (no answer = `pass`).
3. Winner: hu > peng/gang > chi. If several seats claim hu, `multipleWinners` decides who wins.
4. **Information leak to avoid**: if the window closed instantly when nobody could claim,
   players could tell when someone *could* have claimed. To prevent this, the
   `GameSession` keeps every claim window open for a short minimum time (~1 s) after a
   discard.

#### Hand analysis and scoring

- The concealed hand is a 34-entry count array. A recursive search lists **every**
  decomposition into `(4 − exposedMelds)` melds + 1 pair. At most 14 tiles, so this is fast.
- `waits(hand)` = the tile kinds that produce a **legal** win. This is used for the
  single-wait fan and could later power an optional "you're ready" (听) hint.
- Scoring runs every decomposition through R1–R4, scores the ones that pass with the fan
  rules, and keeps the best.

```ts
interface WinRequirement { id: string; check(ctx: WinContext, rules: RuleConfig): boolean }
interface FanRule        { id: string; label: string; evaluate(ctx: WinContext, rules: RuleConfig): number }

export const REQUIREMENTS: WinRequirement[] = [hasTriplet, threeSuits, terminalOrHonor, openDoor];
export const FAN_RULES: FanRule[] = [gangFan, anGangFan, specialSetFan, singleWaitFan, pengPengHu];
// The dealer +1 is applied per payment in scoring.ts, since it depends on who pays.
```

**Adding a rule** = one new file in `rules/requirements/` or `rules/fan/`, one line in
the array, one table of test hands. The `FanBreakdown` sent to clients lists each rule's
`label` and fan, so the score screen explains itself automatically.

#### Projection: hidden information

`projection.ts` is the **only** way state leaves the engine. For seat *s* it includes:

| Data | Sent? |
|---|---|
| Own concealed tiles, drawn tile, legal actions | ✅ |
| Everyone's exposed melds, discards, scores, concealed **count** | ✅ |
| Opponents' an gang | Shown face down. **[DEFAULT]** Revealed when the hand ends. Only its owner sees the tiles; everyone else sees all 4 face down. |
| Opponents' concealed tiles | ❌ Only at hand end: the result carries every hand, and the result screen shows them all |
| Wall order, the next tile | ❌ Never; only `wallRemaining` |
| Opponents' legal actions or pending claims | ❌ Never |

### 5.5 GameSession: timers, reconnection, broadcast

- Each `GameSession` owns one `Match`, a `TurnTimer`, and a seat → userId map.
- **Every state change** sends a fresh `PlayerView` to each seat, plus the `GameEvent[]`
  for animations, logs and sounds. A full snapshot is small (a few KB). Sending it every
  time keeps the client simple and makes reconnecting trivial.
- **Timers** (lobby settings, defaults): discard 20 s, claim window 8 s. `null` means no
  limit: no countdown, and only bots act on their own.
  - On timeout during a turn: discard the drawn tile, or the last tile if the player just
    claimed.
  - On timeout during a claim window: pass.
  - Win and special-set offers are **never** taken automatically.
- **Auto-discard after kou pai**: when a locked hand's only move is throwing the tile it drew (it can't
  win), the session throws it `autoDiscardMs` (1 s) after the draw, whatever the time limit.
- **Away players**: when a player disconnects, leaves the table page (`game:away`) or leaves the
  lobby, a bot plays their seat (§5.6), so nobody is ever blocked. After a disconnect it waits
  3 s first, long enough for a page reload.
- **Abandon**: **[DEFAULT]** if every human player is away for more than 5 min, the game is
  dropped.
- **Coming back**: being online again isn't enough. The bot hands the seat back when the table
  page loads and sends `game:resync`.
- When the match ends, a `MatchRecord` is saved and user stats are updated.
- **Points**: the engine gets the points each player brings in (`stakes`) and tracks the match
  score (net change), so `points = stakes + score`. It limits payments to what a player has and
  ends the match when someone reaches 0. The `gameEnded` event hands the result back to the
  lobby, also when a game is abandoned.

### 5.6 Bots

- `chooseAction(view: PlayerView)` is a pure function of the **same view a person in that seat
  gets**. Hidden tiles and the wall order never reach it, so it can't cheat. A test checks that
  its decision stays the same when every hidden tile is reshuffled.
- It scores every legal option by the hand it leads to:
  - the distance to a legal win, where a missing triplet, suit, terminal/honor or open door
    counts as extra steps;
  - how many unseen tiles would improve the hand, or win once it is ready;
  - value: peng peng hu, gangs and first-turn sets;
  - the risk of the discard, based on opponents' exposed melds, their discards, and how far
    the wall has run down.
- It locks its hand (扣牌) when ready with at least 3 live winning tiles.
- A decision takes about 1 ms. Bots wait 1.2 s on their turn so people can follow. They answer
  claims within the minimum claim window, so their timing gives nothing away.
- If a bot ever fails to choose, the session plays the time-out move and logs an error.

### 5.7 Lobbies and friends

- `Lobby { id, code (6 chars), name, hostId, visibility: 'public' | 'friends' | 'private', seats: [userId | null] x4, ready: boolean[4], settings, status: 'open' | 'full' | 'inGame' }`
- **Finding lobbies**: `GET /lobbies` returns lobbies that are public **or** that have a
  friend in them, and that aren't started. Live updates come through the `lobby:list` room.
- **Joining**: from the browser list, by code (works for private lobbies), or by
  accepting a friend's invite.
- **Starting**: the host clicks Start when the seats are 4/4 and everyone is ready. Seats
  map to winds: seat 0 = East (first dealer). **[DEFAULT]** Seat order is shuffled at start.
- **Points** (RULES.md §8.1): the lobby keeps `points: Map<userId, number>`. Players without an
  entry have `settings.startingPoints`. The map is cleared when the host changes the starting
  points or a player runs out, and goes away with the lobby. It is never stored.
- **Bots in lobbies**: the host adds one to an empty seat (`lobby:addBot`) and removes it like a
  player (`lobby:kick`). Bots have ids like `bot:…`, are always ready, and have no user record.
- **Leaving and rejoining**: a lobby remembers `pastMembers` (people who left or lost their
  connection, not the ones who were kicked). `GET /lobbies` marks lobbies they can return to with
  `rejoin: true` and lists them first, even private ones or ones that are playing. During a game,
  only its own players can come in. Leaving hands the seat to a bot; `lobby:join` gives it back.
- **Closing**: a lobby closes as soon as no people are left in it, and takes its running game with
  it (unsaved). A player who is disconnected during a game keeps their seat, so the lobby stays
  open for them until the game ends or is abandoned (§5.5).
- **Playing again**: after a match the lobby stays open with ready checks cleared. The
  match-over screen has Play again (ready) and Start the next match (host), and the
  `game:started` event takes everyone to the new game.
- **Friends**: search a user → send request → the recipient gets a live notification
  through `user:{id}` → accept or decline. The friends list shows presence (online / in
  lobby / in game) and has a "join their lobby" button.

### 5.8 API surface

**REST** (all under `/api`; everything except register/login requires auth)

| Method | Path | Purpose |
|---|---|---|
| POST | `/auth/register` | Create account → `{ token, user }` |
| POST | `/auth/login` | → `{ token, user }` |
| POST | `/auth/guest` | `{ displayName? }` → `{ token, user }` (temporary guest account) |
| POST | `/auth/upgrade` | Guest picks a username and password; same player, same token |
| POST | `/auth/logout` | Revoke token |
| GET | `/auth/me` | Current user |
| GET | `/users/search?q=` | Find players to add |
| GET | `/users/:id` | Public profile and stats |
| GET | `/friends` | Friends with presence |
| GET | `/friends/requests` | Incoming and outgoing |
| POST | `/friends/requests` | `{ username }` |
| POST | `/friends/requests/:id/accept` · `/decline` | |
| DELETE | `/friends/:userId` | Remove friend |
| GET | `/lobbies` | Lobby browser |
| GET | `/lobbies/:code` | Lobby preview before joining |
| GET | `/users/:id/matches` | Match history |
| GET | `/lobbies/current` | The lobby you are in |
| GET | `/games/current` | The game you are playing (rejoin after reload) |

**Socket.IO** (one connection, authenticated at handshake)

| Direction | Event | Payload |
|---|---|---|
| S→C | `presence:friendUpdate` | `{ userId, status }` |
| S→C | `friends:request` / `friends:accepted` | `FriendRequest` |
| C→S | `lobby:create` | `{ name, visibility, settings }` |
| C→S | `lobby:join` / `lobby:leave` | `{ code }` |
| C→S | `lobby:ready` | `{ ready }` |
| C→S | `lobby:kick` / `lobby:invite` | `{ userId }` |
| C→S | `lobby:addBot` | — (host only, not during a game) |
| C→S | `lobby:updateSettings` | `LobbySettingsInput` (host only, not during a game) |
| C→S | `lobby:start` | — |
| S→C | `lobby:state` | `LobbyDetail` |
| S→C | `lobby:listChanged` | `LobbySummary[]` (for the browser page) |
| S→C | `lobby:invited` | `{ from, lobbyCode }` |
| S→C | `game:started` | `{ gameId }` → client goes to `/game/:id` |
| C→S | `game:action` | `{ gameId, version, action: PlayerAction }` (ack: `{ ok } \| { error }`) |
| C→S | `game:resync` | `{ gameId }` (the player is at the table: takes over from the bot) |
| C→S | `game:away` | `{ gameId }` (the player left the table page: a bot takes over) |
| S→C | `game:view` | `{ view: PlayerView, events: GameEvent[] }` |
| S→C | `game:error` | `{ code, message }` |

Every `game:action` includes the `version` the client saw. The server rejects stale
actions, so double-clicks and lag can't trigger the wrong move. Inputs are validated with
class-validator, plus the engine's own legality check.

## 6. Client

### 6.0 Server address

`SERVER_URL` (a build-time constant, set by `define` in `angular.json` or `ng build --define`) says where the server is.
It's empty by default, which means the page's own address: the dev server forwards `/api` and `/socket.io` to
port 3000. The GitHub Pages workflow (`.github/workflows/deploy-client.yml`) fills it in. On the server side,
`CLIENT_ORIGIN` lists the pages allowed to call the API, separated by commas.

### 6.0.1 Phones

- `DeviceService.isPhone` is true on a small **touch** screen. Every phone-only `@media` rule uses the same
  condition, so a desktop browser never matches, not even in a narrow window.
- The game page has two templates around the same components: the desktop table, and a phone table with one lane
  per player in playing order (seat, melds, discards) above your own tiles.
- Tile sizes come from the `--tile-h-*` variables. Only `styles.scss` sets them, and only for phones.
- On any touch screen, one tap chooses a tile and a second one discards it.

### 6.1 Folder structure

```
client/src/app/
├── app.ts / app.config.ts / app.routes.ts   Shell (header, friends panel, toasts), lazy routes
├── core/
│   ├── services/
│   │   ├── api.service.ts              Typed REST calls
│   │   ├── auth.service.ts             Token in sessionStorage (one sign-in per tab), current user signal
│   │   ├── socket.service.ts           The single socket: on(event), request(event) → ack, reconnect$
│   │   ├── notification.service.ts     Toasts, optionally with an action button (Accept, Join)
│   │   └── sound.service.ts            Synthesized sound effects (Web Audio), mute toggle
│   ├── i18n/                           English / 中文 dictionaries, I18nService, | t pipe
│   ├── interceptors/auth.interceptor.ts
│   └── guards/auth.guards.ts           authGuard, guestGuard
├── features/
│   ├── auth/auth.page.ts               Sign in and create account (mode from route data)
│   ├── home/home.page.ts               Lobby browser (lobbies to rejoin highlighted first), create lobby, join by code
│   ├── lobby/
│   │   ├── lobby-room.page.ts          4 seats, points, ready, kick, invite friends, settings, start
│   │   ├── lobby-settings-form.component.ts  Settings form (create card and lobby room)
│   │   └── lobby.store.ts              Current lobby; invites, kicks and game start (global listeners)
│   ├── friends/
│   │   ├── friends-panel.component.ts  Friends with presence, requests, add by username
│   │   └── friends.store.ts
│   ├── game/
│   │   ├── game-table.page.*           Layout: 3 opponents, center ponds + info, my area, sidebar
│   │   ├── game.store.ts               view = signal<PlayerView>, timer, log, sounds, sends actions
│   │   ├── hand-order.ts               Display-only tile order (keeps your arrangement)
│   │   └── components/
│   │       ├── player-hand             My tiles: CDK drag-drop (reorder / to table), double-click
│   │       ├── seat-panel              Opponent: wind, points, backs, melds, connection
│   │       ├── meld-group              One meld, tiles upright; an gang face down for everyone but its owner
│   │       ├── discard-pond            A seat's discards, claimable tile highlighted
│   │       ├── discard-heap            Everyone's discards in one messy heap (discardPile: heap); each tile's spot is seeded by its id
│   │       ├── action-bar              Hu / Gang / Peng / Chi (+ picker) / special sets / 听 / Pass
│   │       ├── result-dialog           Hand result (fan, payments, revealed hands), match over, play again
│   │       ├── scoreboard              Per-hand score changes, totals and points
│   │       └── turn-log                Moves with their tiles, grouped by hand (built by game-log.ts)
│   └── profile/profile.page.ts         Stats and recent matches
└── shared/
    ├── components/tile.component.ts    One tile: its image from public/tiles, or a CSS face-down back
    └── pipes/tile-label.pipe.ts
```

### 6.2 State flow (one direction)

```
socket 'game:view' ──► GameStore.view.set(view)   (dropped if view.version is older than current)
                              │
                              ▼ computed signals
     myHand, canDiscard, discardableIds, actionButtons, isMyTurn, secondsLeft
                              │
                              ▼
         components render ──► user input ──► GameActionsService.send(action)
                                                    │
                                                    ▼
                                        'game:action' {version, action}
```

The client **never** changes game state on its own. After sending an action it only
greys out the controls until the next `game:view` arrives. This makes it impossible to
show a move the server didn't accept.

### 6.3 Controls

- **Double-click a tile** in your hand → `discard`, if that tile id is in `legalActions.discard.tileIds`.
- **Drag a tile into the discard pond** (CDK `cdkDropList` connected from the hand to the
  pond) → `discard`. Dropping anywhere else does nothing.
- **Drag inside your hand** → reorders tiles locally. This is display only, stored in the
  component, and never sent to the server. A "sort" button resets the order. When a new
  view arrives, the client keeps the player's order for tiles that are still in hand and
  adds new tiles on the right.
- The **drawn tile** sits slightly apart on the right, as at a real table.
- **Claim prompts**: the action bar shows only the buttons that appear in `legalActions`.
  Chi with several options opens a picker in the action bar showing each candidate sequence.
- Optional: keyboard shortcuts (H / G / P / C / Space=pass).

### 6.4 Table layout

```
             ┌──────── opposite (seat+2): backs, melds ────────┐
             │                                                  │
  left       │        discard ponds (4, facing each player)     │   right
 (seat+3)    │        center: wall count · dealer · timer       │  (seat+1)
  上家        │                                                  │  下家
             └──────────────────────────────────────────────────┘
               my melds ·  my hand (drag/dblclick) · drawn tile
               action bar: [Hu] [Gang] [Peng] [Chi] [Pass]
```

The table is always rotated so the local player sits at the bottom. The view is built
around `view.mySeat`.

Tile art: one 50×64 PNG per tile in `client/public/tiles/`, named `wan-1` … `bing-9`, `wind-east` …
`wind-north`, `dragon-red`, `dragon-green`, `dragon-white` (from `TILE_LABELS[kind].asset` in `common/`). They were cut from a
single reference sheet, which also gave `flower-1..4` and `season-1..4` (unused, since there are no flower tiles). Face-down
tiles are drawn in CSS.

## 7. Security and fairness

- The wall uses `crypto.randomInt` (Fisher-Yates) and never leaves the server.
- Projection rules (§5.4) are enforced in a single place and covered by tests ("no
  PlayerView ever contains another seat's concealed tile ids").
- Every action is checked against: correct game, the user's own seat, current `version`,
  and the engine's legality check. Any failure is rejected and nothing changes.
- Per-socket rate limit on `game:action` and `lobby:*`.
- Passwords are hashed with scrypt. Tokens are random and server-side, so they can be
  revoked.
- CORS is limited to the client's origin.

## 8. Testing

| Layer | Tool | Focus |
|---|---|---|
| Engine | Vitest | Table-driven tests: hand → is it legal? → decomposition → fan → points. One test file per rule. Full-hand scripts with a fixed, known wall (`fixedWall([...])`). Property tests: tile count stays 136 and no tile id is ever duplicated. |
| Server services | Vitest + Nest testing | Lobby lifecycle, friend flows, auth, reconnecting to a game. |
| Gateways (e2e) | Vitest + socket.io-client | 4 fake clients play a scripted hand end to end. |
| Client | Vitest (Angular unit-test builder) | Store logic, action-bar button mapping, drag-drop → action. |
| Dev tool | `DEV_RIGGED_WALL` env | Start a real game with a preset wall to test special cases in the browser. |

## 9. Implementation plan

Each milestone ends in something that runs and can be tested. **Status: milestones 1–11 are implemented.**

1. **Scaffold**: root config, `client/` (ng new, standalone), `server/` (nest new),
   `common/`, path aliases, lint/prettier, workspace file, README with run commands.
2. **Engine core**: tiles, wall with injectable RNG, hand analyzer (decompositions,
   waits). Tests.
3. **Rules and scoring**: R1–R4, fan modules, `scoring.ts`, `RuleConfig`. Tests for
   each rule, plus the examples from RULES.md.
4. **Round state machine**: legal actions, claim resolver, gang replacement, rob kong,
   special sets, draw game, match with dealer rotation. Full scripted-hand tests.
5. **Persistence and auth**: repositories + in-memory implementations, register/login,
   guards, socket handshake auth. Angular login/register pages, interceptor, guards.
6. **Friends and presence**: REST + live notifications. Friends panel.
7. **Lobbies**: browser, create, join by code, invite, ready, start.
8. **Game gateway**: GameManager, GameSession, projection, timers, reconnection, e2e
   test with 4 socket clients.
9. **Game table UI**: tiles, hand with drag-drop and double-click, ponds, melds, action
   bar, chi picker, special-set prompt, timer, result dialog.
10. **Match flow**: multiple hands, scoreboard, end-of-match screen, match history,
    stats.
11. **Polish**: animations from `GameEvent`s, sounds, responsive layout, translations
    (zh / en).

Later: bots filling empty seats (the `Seat` abstraction is ready for it), spectators,
real database (swap the persistence module), in-game chat.
