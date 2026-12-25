# Multiplayer server (`apps/server`)

The server is the authority for online matches. Clients send intents; the server runs the shared deterministic simulation (`createMatch` / `stepMatch` from `@slap/shared`) and broadcasts snapshots and presentation events. The protocol contract is `packages/shared/src/protocol.ts`.

## Layout
| File | Role |
| --- | --- |
| `src/index.ts` | Bootstrap. Reads the environment config, starts the server, and handles graceful SIGTERM/SIGINT. |
| `src/config.ts` | Environment variables and their defaults. |
| `src/server.ts` | `createSlapServer(opts)` returns `{ port, rooms, close() }`. It provides the HTTP `/health` endpoint, Socket.IO with the Origin allowlist, the per-IP and per-socket limits, the global tick loop and the sweep timer. It maps socket events to `RoomManager` calls and contains no game rules. |
| `src/rooms.ts` | `RoomManager`, which holds all room, match, intent and reconnect rules. It has no sockets and no timers. The clock and randomness are injectable, and output goes through `RoomHooks`. |
| `src/clientIp.ts` | Finds the player's address for the per-IP limits. IPv6 is grouped by /64. |
| `src/rateLimit.ts` | `TokenBucket` and `KeyedRateLimiter`, both with an injectable clock. |
| `src/__tests__/` | `rooms.test.ts` holds the unit tests and drives a full match synchronously. `security.test.ts` attacks the server: floods, connection hoarding, forged addresses. `server.test.ts` runs real Socket.IO clients against port 0. |

The server runs TypeScript directly with `tsx`, so there is no build step.

## Protocol walkthrough
1. **`room:create`** `{version, appearance}` → ack `JoinResult`.
   - The creator becomes player 0 and the status is `waiting`.
   - The room code is `ROOM_CODE_LENGTH` characters from `ROOM_CODE_ALPHABET`, chosen with `crypto.randomInt` and guaranteed unique.
   - The ack includes a `playerToken`: 128 random bits, base64url-encoded.
2. **`room:join`** `{version, roomCode, appearance}`.
   - Codes are case-insensitive.
   - The joiner fills seat 1 and the status becomes `readying`. Both players receive `room:state`.
3. **`room:ready`** `{ready}`.
   - When both connected players are ready, the status becomes `playing`.
   - The server creates the match with a crypto-random 32-bit seed and clears the ready flags.
4. **While `playing`**:
   - Each tick, every player receives `match:snapshot` `{state, ackSeq}`. `ackSeq` is the highest intent seq the server accepted from that player.
   - When the tick produced sim events, both players also receive `match:events` `{tick, events}`.
5. **`matchOver`**: when the sim reaches it, the status becomes `finished`, `room:state` is broadcast and ticking stops. The final snapshot already holds the winner.
6. **`room:rematch`**: each vote sets `wantsRematch` and is broadcast. When both players have voted, a new match starts with a new seed and the status returns to `playing`.

   **`room:arena`** (creator only, never during a match): sets the arena both players see. Only known ids or `random` are accepted, changes are rate limited, and `random` is rolled by the server at the start of each match. Scenery only.
7. **`room:leave`**: the room is removed and the opponent receives `room:closed('OPPONENT_LEFT')`. This applies in every status, including the lobby.
8. **`net:ping`**: the server acks immediately.

The server broadcasts `room:state` on every change. Errors arrive as `{ok:false, error}`:
- `BAD_REQUEST`: a malformed request, an appearance that `sanitizeAppearance` rejects, or a socket that is already seated.
- `VERSION_MISMATCH`: `version !== PROTOCOL_VERSION`.
- `ROOM_NOT_FOUND`
- `ROOM_FULL`
- `BAD_TOKEN`
- `RATE_LIMITED`: also returned when the server is at `MAX_ROOMS`.

### Tick and snapshot rate
- A single global loop steps every running room at `TICK_RATE` (30 Hz).
- The loop is drift-corrected against an absolute schedule. It catches up at most 5 ticks after a stall and drops any longer backlog, so a stalled server never fast-forwards a match.
- Snapshots go out on every tick, 30 per second per client. A `MatchState` is a few hundred bytes, so this is roughly 10–15 KB/s per client, which keeps client interpolation simple.

## Anti-cheat and abuse rules
- **Clients never decide outcomes.** HP, hits and rounds come only from `stepMatch` on the server.
- **Strict intent validation.** The server requires:
  - a plain object with a safe positive integer `seq`
  - an `intent.type` from `slap` / `dodge` / `block` / `taunt`
  - a `power` of `quick` or `heavy`, and a boolean `held`

  The server rebuilds the intent object from the validated fields, so extra fields are never forwarded. It drops anything else silently.
- **Intents are accepted only when** the socket is bound to a seat and the room is `playing` with both players connected. The intent goes only into the sender's own `InputBuffer`.
- **Replay protection.** The server requires `seq > lastAcceptedSeq` for the seat, and drops duplicates and replays. The seq is per connection, as the protocol header says: it resets to 0 when a seat is rebound by `room:resume`. A rematch does not reset it.
- **Rate limits** (all token buckets):
  - **Intents:** `MAX_INTENTS_PER_SECOND` (20/s, burst 20) per seat. Throttled intents are dropped and their seq is not consumed.
  - **Room attempts:** `room:create`, `room:join` and `room:resume` share a limit of `ROOM_ATTEMPTS_PER_MINUTE` per IP (default 10/min). The limit is checked before any validation, which makes room-code and token guessing impractical: with 31^8 possible codes, guesses at 10 per minute are hopeless.
  - **Socket flood guard:** each socket may send 60 events/s in total. Packets beyond that are dropped.
  - **Flood cut-off:** a connection sending more than 120 packets/s after a burst of 600 is closed. Real play stays far below this.
  - **Connections:** `MAX_CONNECTIONS_PER_IP` and `MAX_CONNECTIONS`, plus 120 new connections per minute per IP. They are counted on the raw Engine.IO connection, so clients that never join are included.
- **Hidden random state.** Snapshots are sent with `rng: 0`, so a modified client cannot predict damage rolls.
- **Payload size.** `maxHttpBufferSize` is 16 KB, so larger packets close the connection.
- **One seat per socket.** A socket that already holds a seat cannot create or join another room.
- **Secrets.**
  - Player tokens are compared in constant time (SHA-256 of both sides, then `timingSafeEqual`), and every seat is checked.
  - Tokens are never logged or put in `room:state`.
  - Appearances always go through `sanitizeAppearance` and are never logged.
  - Room codes appear in logs masked (`AB3*****`).
- **Origin allowlist.**
  - Socket.IO `cors` sets the headers for polling.
  - `allowRequest` also rejects handshakes (WebSocket included) whose `Origin` is not in `CLIENT_ORIGINS`.
  - Requests with no `Origin` are allowed. These come from non-browser clients, which can forge the header anyway. The Origin check is a browser guard, not authentication.
- **Robustness.** Every handler validates its arguments, including that the ack is a function, and runs inside a try/catch, so a malformed packet cannot crash the process.

## Reconnect semantics
- **Detecting a dead connection** takes at most about 10 s when a connection drops silently (Socket.IO `pingInterval` and `pingTimeout` are both 5 s). A closed tab or a network error is detected immediately.
- **On disconnect**, the seat is marked `connected:false` and its input buffer is reset, so a held block is released. `room:state` is broadcast.
  - If the room is `playing`, the match is paused: it is not ticked and no intents are accepted until both players are connected again. A player cannot be beaten while offline.
- **`room:resume`** takes `{version, roomCode, playerToken}` and must arrive within `RECONNECT_GRACE_SECONDS`. It works in every status (`waiting`, `readying`, `playing`, `finished`).
  - It rebinds the seat to the new socket and resets that seat's seq.
  - It acks with the room and sends `room:state` to both players.
  - If a match exists, it immediately sends the resumed socket the latest `match:snapshot`.
  - Ticking resumes on the next loop iteration.
- **A second resume** with the same token takes over the seat and disconnects the older socket. That socket's late `disconnect` event is ignored.
- **When the grace period expires** (checked by a 1 s sweep), the remaining player receives `room:closed('OPPONENT_LEFT')` and the room is removed. If nobody remains, the room is simply removed.
- **Idle TTL.** A room with no activity for `ROOM_IDLE_TTL_SECONDS` (default 30 min) and no match running is closed with `room:closed('EXPIRED')`.
- **Each disconnect starts a fresh grace window**, so a player can stall by repeatedly reconnecting. The opponent can always `room:leave`.
- **Server shutdown** (SIGTERM) sends `room:closed('EXPIRED')` to every seated socket.
- **The grace period is configurable on the server**, but clients only know the shared `RECONNECT_GRACE_SECONDS` constant. Keep the two equal in production.
- **After any close**, sockets are unbound and can create or join a new room.

## Environment variables
| Var | Default | Meaning |
| --- | --- | --- |
| `PORT` | `3001` | HTTP/Socket.IO port. Render and Railway inject this. On Fly, keep the default and match `internal_port`. |
| `CLIENT_ORIGINS` | `http://localhost:5173,http://localhost:4173,https://obamaeverywhere.github.io` | A comma-separated list of exact origins, with no path and no trailing slash. |
| `CLIENT_IP_HEADER` | `cf-connecting-ip` on Render (detected from `RENDER=true`), otherwise unset | The header holding the player's real IP. Only name a header that the host's edge always overwrites, or clients can forge it. It takes priority over `TRUST_PROXY`. |
| `TRUST_PROXY` | `0` | The number of reverse-proxy hops in front of the server, used when `CLIENT_IP_HEADER` is unset or missing. The client IP is then taken from `X-Forwarded-For`, counting that many entries from the right. If the value is too low, every player shares the proxy's IP and its limits. If it is too high, clients can spoof their IP. **Do not rely on it on Render**, where the last entry is a proxy address. |
| `MAX_CONNECTIONS` | `600` | The cap on open connections in total. |
| `MAX_CONNECTIONS_PER_IP` | `30` | The cap on open connections per client IP. It is generous because homes, schools and mobile networks share addresses. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | unset | Where the number of players is kept (see "Player count"). Both are needed; without them the menu shows no number. The token is a secret: set it only in the host's environment settings. |
| `RECONNECT_GRACE_SECONDS` | `30` (the protocol constant) | The reconnect window. |
| `ROOM_IDLE_TTL_SECONDS` | `1800` | The idle-room expiry. |
| `ROOM_ATTEMPTS_PER_MINUTE` | `10` | The per-IP limit on create, join and resume attempts. |
| `MAX_ROOMS` | `300` | The cap on concurrent rooms. Further creates get `RATE_LIMITED`. |

## Local run
```bash
npm install                # once, at the repo root
npm run dev:server         # tsx watch on :3001
curl localhost:3001/health # {"ok":true,"rooms":0,"uptime":3,"ipSource":"socket"}
npm test -w @slap/server   # about 2 s; tests use port 0
npm run typecheck -w @slap/server
```
In `npm run dev`, the web client defaults to `http://<host>:3001`, so two browser tabs (or two devices on the LAN) can play against each other.

## Player count
The menu shows how many people have played. `GET /players` returns `{"players": n}` (`null` when not set up or unreachable) and `POST /players` adds one.
- **What counts:** a browser is counted once, when its first match (practice or online) starts. The same person on a second device, or after clearing browser data, counts again. People who played before this feature are only counted when they play again.
- **Storage:** the total lives in a free [Upstash](https://upstash.com) Redis database, because Render's free plan loses all local data on a restart. Only the total is stored.
- **Abuse:** only requests from the game's own site are accepted, at most 40 new players per address per day. A determined cheater could still inflate the number; it is for fun, not statistics.
- **Tests:** automated browsers (`navigator.webdriver`) are not counted, so checks on the live site do not change the number.

## Deploy (persistent Node host)
The server keeps rooms in memory and needs long-lived WebSockets, so it must run on a persistent Node process, not on serverless functions.

### Render (primary; free web service)
1. In Render, create a **New → Web Service** and connect the GitHub repo.
2. Set **Root directory** to the repo root and leave it blank: the npm workspaces need the root lockfile.
3. Set **Runtime** to Node.
4. Set **Build command** to `npm ci`.
5. Set **Start command** to `npm run start:server`, which runs `tsx src/index.ts` in `apps/server`.
6. Under **Environment**, set:
   - `CLIENT_ORIGINS=https://obamaeverywhere.github.io`. Add any other front-end origins, comma-separated.
   - `NODE_VERSION=24` (the repo needs Node ≥ 20.19).

   Do not set `PORT`, because Render injects it.
7. Set **Health check path** to `/health`.
8. Deploy. The service URL looks like `https://i-wanna-slap.onrender.com`. Check that `/health` returns `ok` and `"ipSource":"header"`. If it says `socket`, all players share one set of limits.

Free-tier caveat: Render spins a free service down after about 15 minutes without traffic. The first request then takes 30–60 s to wake it, and a spin-down drops all rooms. For reliable play, use a paid instance.

### Railway
Create a new project from the GitHub repo. Railway detects npm, so set:
- **Build** to `npm ci`
- **Start** to `npm run start:server`
- the variables `CLIENT_ORIGINS` and `TRUST_PROXY=1`

`PORT` is injected. Generate a public domain under Networking.

### Fly.io
`fly launch` with a Node Dockerfile:
- Base it on `node:24-slim`.
- Run `npm ci` at the repo root.
- Use `CMD ["npm","run","start:server"]`.
- Set `internal_port = 3001` in `fly.toml`.

Then run `fly secrets set CLIENT_ORIGINS=... TRUST_PROXY=1`. Keep `min_machines_running = 1` and run a single machine (see the limitations below).

### Pointing the client at the server
The web client reads `VITE_SERVER_URL` at **build time**. Without it, a production build shows online play as unavailable.
- **Local production preview:** run `VITE_SERVER_URL=https://<your-server> npm run build`.
- **GitHub Pages:** the build step in `.github/workflows/deploy-pages.yml` passes the `VITE_SERVER_URL` Actions variable (currently `https://i-wanna-slap.onrender.com`). To change servers, edit it under Settings → Secrets and variables → Actions → **Variables**, then re-run the Pages workflow. The URL is not secret.
- **The server allowlist:** make sure the Pages origin is in the server's `CLIENT_ORIGINS`. That is `https://obamaeverywhere.github.io`, with no repo path, because an Origin never includes a path.

## Limitations
- **Rooms live in memory.** A restart or redeploy drops every room and match, and clients see a disconnect followed by `ROOM_NOT_FOUND` on resume.
- **Only one instance is supported.** There is no shared state or sticky routing, so do not scale horizontally. Scaling would need a Socket.IO adapter plus room-to-instance affinity.
- **Per-IP limits are approximate** behind NAT or CGNAT, and depend on `TRUST_PROXY` being correct.
- **Snapshots are full state** (no delta compression), which is fine at this state size.
