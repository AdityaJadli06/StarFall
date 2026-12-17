# STARFALL — Cloud Deployment, Free-Tier Optimization & Portability Guide

## 1. Architecture Overview

Starfall uses a decoupled client-predicted + server-authoritative architecture:

- **Client (`public/game.js`, `public/world.js`, `public/field.js`, `shared.js`)**:
  - Renders predicted hitscan tracers, muzzle flash, casing ejection, recoil, impact sparks, surface scars, and thrown grenade/flash trajectories **immediately on the firing frame (≤ 1–2 rendered frames)** using shared geometry/physics in `shared.js`.
  - Assigns a monotonic unique `shotId` (`shotSeq`) to every predicted shot and attaches `shots: [shotId, ...]` to the `input` message (flushed immediately on fire).
  - Reconciles authoritative server `shot` events by `shotId`, preventing duplicate tracers or scars while keeping collision validation, damage, kills, ammo, reload, spread, and firing rates **100% server-authoritative**.
  - Tracks four separate live metrics under **Settings → Graphics → Network diagnostics**:
    - **Ping (RTT)**
    - **Spawn** (input/fire → rendered tracer frame latency)
    - **Server proc** (input receipt → server `trigger()` emission latency)
    - **Hit confirm** (fire → server authoritative `shot` event arrival latency)
- **Multiplayer Backend (`rooms/worker.mjs`, `rooms/wrangler.json`)**:
  - Runs on **Cloudflare Workers + SQLite-backed Durable Objects** (`Lobby` and `Arena`) on the **Workers Free Plan**.
  - Uses direct WebSockets (`/lobby`, `/room/:id`) instead of HTTP polling.
  - Authenticates pilots via short-lived one-time tickets (`/api/ticket`, `/api/claim`) on the frontend origin (`env.SITE`).

## 2. Cloudflare Free-Tier Optimizations

1. **WebSockets instead of HTTP polling**: Eliminates repeated D1 reads/writes and compare-and-swap retries.
2. **Automatic inactive room shutdown**:
   - Empty `Arena` rooms shut down immediately when `phase === 'end'`, or after a 30s reconnect grace period.
   - Idle rooms with zero active player input shut down after 15 minutes.
   - Disconnected `Lobby` sessions clean up after 25 seconds.
3. **Zero background polling**: `Lobby` runs zero intervals when idle; `Arena` clears its 60 Hz step interval (`16 ms`) immediately on `stop()`.
4. **Adaptive network batching**:
   - `Arena` broadcasts snapshots at 20 Hz during `live`, 10 Hz during `buy`, and 4 Hz during `select` / `round` / `vote` / `end` (plus immediate broadcasts on phase transitions, `lock`, `vote`, and `loadout`), cutting non-live WebSocket traffic by ~75%.
   - Client `transmit()` skips redundant unchanged idle inputs up to 220 ms (keeping 5 Hz keepalive) while flushing fire/dash/key transitions immediately.
5. **Minimal SQLite Durable Object storage**: Pilot rating and loadout are only persisted on loadout changes and ranked match completion/abandonment.
6. **Region hint routing**: `Arena` Durable Objects use `request.cf?.continent` (`locationHint`) to place match rooms close to players.
7. **Daily usage monitoring**:
   - `GET https://starfall-rooms.starfall-orbit-7x2.workers.dev/health`
   - `GET https://starfall-rooms.starfall-orbit-7x2.workers.dev/usage` (returns `date`, `roomsStarted`, `wsIn`, `wsOut`, `sqlReads`, `sqlWrites`, `activeUsers`, `activeGroups`, `activeRooms` with zero extra storage writes).

## 3. Deploying the Cloudflare Multiplayer Backend

```bash
cd rooms
npx wrangler whoami
npx wrangler deploy
```

Ensure `rooms/wrangler.json` matches your frontend origin in `vars.SITE` (currently `https://starfall-orbit-7x2.keenhoneydew128.chatgpt.site`) and keeps `new_sqlite_classes: ["Lobby", "Arena"]` (compatible with the Cloudflare Free Plan).

## 4. Deploying the Frontend on Vercel (Option 1 — Recommended)

`dist-vercel/` contains a ready-to-deploy static frontend bundle (`vercel.json`, `public/`, `shared.js`, `vendor/three.module.js`) configured to talk directly to `https://starfall-rooms.starfall-orbit-7x2.workers.dev` for both `/api/ticket` authentication and WebSocket gameplay:

```bash
node vercel-build.mjs
cd dist-vercel
npx vercel --prod
```

Or import `dist-vercel` via GitHub in Vercel with Framework Preset **Other** and Output Directory `.`. All `https://*.vercel.app` origins are already permitted by `rooms/worker.mjs` (alongside `env.SITE`).

## 5. Updating the ChatGPT-Hosted Frontend

The ready-to-deploy ChatGPT bundle is built in `work/starfall-live/dist/` (with `.openai/hosting.json` preserving `project_id: appgprj_6b22d5da5ef88191ab025b6b892607ac` and D1 binding `DB`).

To rebuild the bundle after any frontend change:

```bash
cd work/starfall-live
node build.mjs
```

Deploy `work/starfall-live/dist` through ChatGPT's hosting step to preserve `https://starfall-orbit-7x2.keenhoneydew128.chatgpt.site/`.

## 5. Portability to Any Other Hosting Provider

Starfall has zero platform lock-in:

- **Self-hosted / VPS / Render / Fly.io / Railway**:
  - Run `npm ci --omit=dev && PORT=3180 node server.mjs` directly from the `Starfall/` folder.
  - `server.mjs` serves all static assets (`public/`, `shared.js`, `vendor/three.module.js`) and handles WebSocket matchmaking, rooms, and persistence in `data/accounts.json` (configurable via `STARFALL_DATA`).
- **Cloudflare Workers Full-Stack (optional alternative)**:
  - Add `[assets]` binding to `rooms/wrangler.json` and remove `data-cloud` / `/api/ticket` if hosting both static assets and `/lobby` + `/room/*` on a single Workers domain.
