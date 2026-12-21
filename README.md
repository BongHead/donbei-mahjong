# Dongbei Mahjong (东北麻将)

A web-based, 4-player Dongbei mahjong game. The server holds all of the game logic; the browser displays the game and sends the player's moves.

**Fully vibe coded using Claude Opus 5.5**

| Folder | What it is |
| --- | --- |
| [`client/`](client) | Angular 21 web app |
| [`server/`](server) | NestJS 12 server (REST + Socket.IO); the game engine lives here |
| [`common/`](common) | Types and constants shared by both apps (no logic) |
| [`docs/`](docs) | [Architecture](docs/ARCHITECTURE.md) and [game rules](docs/RULES.md) |

## Requirements

- Node.js 24 (24.14 or newer)
- npm 10 or newer. **npm 9 fails to install these projects.** If `npm -v` shows 9.x, run `npm install -g npm@11`, or prefix installs with `npx npm@11`.

## Getting started

Install dependencies in each app:

```powershell
cd server; npm ci; cd ..
cd client; npm ci; cd ..
```

Run both in development, in two terminals:

```powershell
cd server; npm start      # http://localhost:3000/api (restarts on change)
```

```powershell
cd client; npm start      # http://localhost:4200
```

The Angular dev server sends `/api` and `/socket.io` requests to port 3000 (see `client/proxy.conf.json`), so the browser only needs `localhost:4200`.

## Useful scripts

| | `server/` | `client/` |
| --- | --- | --- |
| Dev server | `npm start` | `npm start` |
| Build | `npm run build` | `npm run build` |
| Unit tests | `npm test` | `npm test` |
| E2E tests | `npm run test:e2e` | — |
| Lint | `npm run lint` | `npm run lint` |
| Type check | `npm run typecheck` | (part of `build`) |
| Format | `npm run format` | `npm run format` |

Server settings come from environment variables, or from `server/.env` if it exists. Copy `server/.env.example` to start.

## Hosting: page on GitHub Pages, server on your PC

The page and the server can live at different addresses. The page is built with the server's address in it, and the server only accepts API calls from the pages listed in `CLIENT_ORIGIN`.

**Server** (your PC, or any machine with Node):

1. In `server/.env`, set `SEED_USERS=false` and `CLIENT_ORIGIN=https://<your-name>.github.io`.
2. Build and start it. Unlike `npm start`, this doesn't restart when files change:

   ```powershell
   npm --prefix server run build
   ```

   ```powershell
   npm --prefix server run start:prod
   ```

3. Give it a public `https://` address that stays the same, for example with [Tailscale Funnel](https://tailscale.com/docs/features/tailscale-funnel): `tailscale funnel 3000`. GitHub Pages uses HTTPS, so browsers refuse a plain `http://` server.

**Page** (GitHub Pages):

1. In the repository, open Settings → Pages and set Source to **GitHub Actions**. On GitHub's free plan, Pages needs a public repository.
2. In Settings → Secrets and variables → Actions → Variables, add `SERVER_URL` with the server's `https://` address.
3. Push to `main`. The page is published whenever `client/` or `common/` changes. After changing `SERVER_URL`, run **Deploy client to GitHub Pages** by hand in the Actions tab.

Set up a database too (below), or restarting the server erases all accounts. Lobbies and running games are lost on a restart either way.

## Saving data in MongoDB

Without a database, the server keeps everything in memory. To keep accounts, sign-ins, friends and match history, create a (free) MongoDB Atlas cluster and put its connection string in `server/.env`:

```ini
MONGODB_URI=mongodb+srv://user:password@cluster.example.mongodb.net
```

- The server creates its database (`dongbei-mahjong`, or `MONGODB_DATABASE`) and indexes by itself.
- If it can't connect at startup, it stops and says why. The usual cause is that the computer's IP address isn't in Atlas under **Network Access**.
- `SEED_USERS` is ignored, because the test accounts' password is public.
- Tests never use this database. To also test the MongoDB code, set `TEST_MONGODB_URI`: it uses a temporary database and deletes it afterwards.

## Playing as a guest

On the sign-in page, **Play as guest** (with an optional nickname) starts playing right away, without an account. Guests can create and join lobbies and play full matches. They can't add friends. A guest account is deleted when the guest signs out, or after a day if they just close the page. On the profile page, a guest can pick a username and password to turn it into a regular account. They keep their stats and stay in their current lobby or game.

Guests are also a quick way to fill a test table: use 4 tabs and click **Play as guest** in each.

## Trying a 4-player game on one computer

1. Put `SEED_USERS=true` in `server/.env`. The server then creates `test1` … `test4` (password `password1`) every time it starts.
2. Open 4 browser tabs at http://localhost:4200. **Each tab has its own sign-in**, because the session is kept per tab. Sign in as a different test account in each.
3. In one tab, create a lobby. In the others, join it from the list or with its code, then click **I’m ready**. The host clicks **Start game**.

Lobby settings: when creating a lobby, and later in the lobby room (host only), you can set:

- hands per match;
- starting points (1000 by default);
- time per turn and time to claim a discard (each can be **No limit**);
- the house rules from [docs/RULES.md §9](docs/RULES.md#9-open-questions--rule-flags): who pays on a discard win, several winners on one tile, fan cap, self-draw bonus, robbing a kong, kou pai (optional or required), who deals after a win (the winning dealer or next player, or the winner), discards in rows or in one messy heap, and the open-door / single-wait / draw-deal options.

Changing settings clears everyone's ready check.

Points: wins and losses move points between players, as described in [docs/RULES.md §8.1](docs/RULES.md#81-points). When a match ends, players can click **Play again** and the host can start the next match without leaving the table. Points carry over until the lobby closes. If a player runs out, the match ends right away and everyone goes back to the starting points for the next one. Changing the starting points also resets everyone's points.

Bots: the host can fill any empty seat with **Add a bot**, so one person is enough to play. Bots are always ready, have their own points, and only know what a player in their seat can see.

Leaving and rejoining: if a player loses their connection or goes to another page, a bot takes over after 3 seconds. **Leave** hands the seat to a bot right away. Either way, the lobby is highlighted at the top of that player's lobby list, and **Rejoin** gives them their seat and points back. When only bots are left in a lobby, it closes right away, together with its game. Someone who is only disconnected during a game still counts as being there, until the game ends or everyone has been away for 5 minutes.

Controls at the table:

- **Discard**: double-click a tile, or drag it onto the table.
- **Rearrange your hand**: drag tiles within it. **Sort** puts them back in order. Only you see your order.
- **Hu / Gang / Peng / Chi / Pass**: buttons appear only when the server says the move is legal. Chi with several possible pairs asks which one.
- **On a phone or tablet**: tap a tile to choose it and tap it again to discard it, or drag it up onto the table. Phones get their own layout, upright or sideways; **Scores** opens the scores and the game log.
- **Kou pai (扣牌)**: the button appears when you can throw a tile and be one away from winning. Press it, then throw one of the tiles that stay bright. Your hand is locked from then on, and a win is worth 1 more fan. Each tile you draw after that is thrown for you, unless it wins.
- **First turn**: holding 中发白 or 东南西北 shows a button to lay them down.

## Status

All 11 milestones in [docs/ARCHITECTURE.md §9](docs/ARCHITECTURE.md#9-implementation-plan) are implemented. That covers accounts, friends with live presence, lobbies (public, friends-only, or code-only), the full game with timers and reconnection, scoring per [docs/RULES.md](docs/RULES.md), match history and stats, and an English/中文 interface with sound.

Limitations for now:

- **Lobbies and running games are only in server memory**, so they're lost when the server restarts, even with a database.
- **Ambiguous rules use defaults.** Each one is a flag listed in [docs/RULES.md §9](docs/RULES.md#9-open-questions--rule-flags).
