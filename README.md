# STARFALL · 1.2

**Orbital 3D FPS** built with Three.js, WebSockets, client-side projectile prediction, and a `60 Hz` server-authoritative combat engine.

## Play Online

| Deployment | Link | Best For | Notes |
| --- | --- | --- | --- |
| **Primary · Vercel + Cloudflare** | [starfallfps.vercel.app](https://starfallfps.vercel.app/) | Everyday matches & competition play | Always-on (`0` cold sleep), persistent pilot profiles & RP, `~7–11 ms` predicted projectile spawn, isolated Durable Object rooms (`100k` req/day free tier) |
| **Backup · Render (Node.js)** | [starfall-raux.onrender.com](https://starfall-raux.onrender.com/) | Long marathon sessions | Unlimited daily WebSocket messages; sleeps after `15` min idle (`~30–50s` wake-up) with temporary session profiles |
| **ChatGPT Hosted Mirror** | [starfall-orbit-7x2.keenhoneydew128.chatgpt.site](https://starfall-orbit-7x2.keenhoneydew128.chatgpt.site/) | Original ChatGPT site URL | Preserved static/D1 deployment |

> **Tip:** Friends must use the **same link** to join the same party and match. Open **Settings → Graphics → Network diagnostics** to inspect **FPS**, **Ping**, **Spawn**, **Server proc**, and **Hit confirm** live in-game.

---

## Play with Friends

1. Open [starfallfps.vercel.app](https://starfallfps.vercel.app/) in Chrome or Edge on a desktop with WebGL, a mouse, and a keyboard.
2. Enter a **Game name** and a unique **Username** (`3–18` letters `A–Z`, digits, or underscores, case-insensitive). Use separate browser profiles or devices for multiple players on the same PC.
3. Click **Invite friends → Copy party invite** or share your 6-character party code (**Join party**). A party holds up to `5` pilots.
4. The party leader selects a mode (and scoring preset for **Ranked** / **Unranked**) and clicks **Find match**. Open slots fill with bots after `6` seconds, or click **Start now** immediately.
5. Choose an astronaut and **Lock in** (`35s` timer; unique per team). Click **Click to deploy** to lock the mouse.
6. Press **B** during preparation (`18s` round 1, `12s` later rounds) or anytime in **Training** to pick your primary, sidearm, and knife. Switch carried gear with **1 / 2 / 3** or the mouse wheel.

Click your name in the lobby and choose **Save pilot file** to back up your `.starfall` keyfile. Keep it private — use **Returning pilot? Load pilot file** to restore your pilot on another browser or device using the same host.

---

## Modes & Arenas

| Mode | Rules |
| --- | --- |
| **Unranked** | 5v5 tactical. Attackers plant a fictional nuke (`2.5s`) and hold a `35s` countdown; defenders protect or defuse (`4s`). Sides swap after `14` rounds. |
| **Ranked** | Same tactical rules starting at `1,000` RP (`+20` win, `-20` loss/early exit, `0` draw). Matchmaker compares party averages within `250` RP. |
| **Team Deathmatch** | Two teams race to `60` eliminations or the highest score after `8` minutes. |
| **Deathmatch** | Free-for-all race to `30` eliminations or the leader at `8` minutes. |
| **Training** | **Luna Range** free practice with `5` moving targets, live accuracy stats, instant loadout changes, replenishing grenades, and `4` timed aim exercises. |

### Scoring Presets (Ranked & Unranked)

Click **Win condition** in the lobby to switch:
- **First to 15 (default):** Regulation up to `28` rounds. At `14–14`, overtime alternates sides until one team wins `2` consecutive rounds, with a `12s` unanimous draw vote after each split pair.
- **First to 14:** Ends immediately at `14` wins (no overtime).

### Arenas

- **Permafrost** (Europa, `92 m`) · **Sunforge** (Io, `100 m`) · **Veil** (Andromeda, `86 m`) · **Breakwater** (Triton, `102 m`) · **Caldera** (Mars, `108 m`) · **Umbra** (Titan, `96 m`)
- **Luna Range** (`72 m`, Training + stepped jetpack course)

---

## Luna Range Drills

Choose **Training**, lock in, and click **Aim drills** (or press **T** during free practice). Pick **Rookie**, **Pilot**, or **Ace** and a `30s` or `60s` timer:

| Exercise | Objective |
| --- | --- |
| **Burst grid** | Hit 3 targets in any order; each relocates on impact. |
| **Reaction** | Hit targets before they vanish; faster hits score higher. |
| **Tracking** | Keep the crosshair on the moving target to accumulate score. |
| **Pinpoint** | Precision small targets (`+160` per hit, `-45` per miss). |
| **Free practice** | Shared arena with 5 moving astronauts, full loadout testing, and jetpack course. |

---

## Default Controls

| Input | Action |
| --- | --- |
| **W A S D**, Mouse | Move and look |
| **Left Shift**, **C** | Hold to sprint / sneak |
| **Space** | Jump & hold for jetpack thrust (recharges on landing) |
| **Q** | Dash (`3s` cooldown) |
| **Left / Right Mouse** | Fire / Aim down sights |
| **1**, **2**, **3** / Wheel | Primary / Sidearm / Knife |
| **R** | Reload |
| **G**, **F**, **H** | Grenade, Flash, Heal (`+50` HP) |
| **E** | Hold to plant or defuse |
| **B** | Loadout menu (preparation or training) |
| **T** | Aim drills (training) |
| **Tab** | Scoreboard |
| **Esc** | Release mouse / Match menu |

---

## Architecture & Networking

- **Client-side prediction (`public/game.js`, `shared.js`, `public/world.js`, `public/field.js`):** Hitscan tracers, muzzle flash, casings, impact sparks, surface scars, and thrown grenade/flash physics render immediately on the firing frame (`~7–11 ms`), tagged with unique `shotId`s and reconciled against authoritative server events without duplicate visuals.
- **Server-authoritative simulation (`match.mjs`, `combat.mjs`, `navigation.mjs`, `pilots.mjs`):** `60 Hz` fixed-timestep physics, lag-compensated hit validation, damage, kills, ammo, reload, and bot navigation.
- **Cloudflare Workers + SQLite Durable Objects (`rooms/worker.mjs`):** Dedicated `Lobby` and per-match `Arena` Durable Objects over WebSockets with region-hint routing, adaptive snapshot rates (`20 Hz` live / `10 Hz` buy / `4 Hz` menus), automatic inactive room shutdown, and daily usage metrics at `/usage`.

---

## Run Locally or Self-Host

Requires **Node.js 20+**.

```bash
npm ci --omit=dev
npm start
```

Or double-click **Play Local.cmd** on Windows to launch `http://localhost:3180` (plus your LAN IP for same-Wi-Fi play and **Online invite** via Pinggy).

- Run tests: `npm test` (`29` unit, simulation, WebSocket, and `100–800 ms` latency tests)
- Build Vercel static bundle: `node vercel-build.mjs` (outputs to `dist-vercel/`)
- Full deployment & portability guide: see [DEPLOY.md](DEPLOY.md)

| Path | Purpose |
| --- | --- |
| `server.mjs`, `host.mjs`, `online.mjs`, `relay.pub` | Standalone Node.js HTTP/WebSocket host, accounts, LAN & Pinggy invites |
| `match.mjs`, `combat.mjs`, `pilots.mjs`, `navigation.mjs` | Match rules, server-authoritative combat, bots, visibility graph |
| `shared.js` | Maps, roster, weapon stats, movement & shared hitscan/grenade prediction |
| `rooms/` | Cloudflare Worker & SQLite Durable Objects (`Lobby`, `Arena`) |
| `public/` | Three.js renderer, audio mixer, HUD, range drills, WebSocket client |
| `cloud/` | Legacy D1 Worker reference & schema |
| `test/` | Simulation, socket, layout, online, and latency reconciliation tests |
| `licenses/` | Font, icon, and sound credits |

---

## Credits & Licenses

Runtime uses [Three.js](https://threejs.org/) and [ws](https://github.com/websockets/ws). Typography uses Barlow Condensed, Space Grotesk, and IBM Plex Mono; UI icons use Lucide; audio mixes edited CC0 samples with browser WebAudio synthesis (see `licenses/`).
