# STARFALL · 1.2

[Play online](https://starfall-orbit-7x2.keenhoneydew128.chatgpt.site/) in a desktop browser with WebGL, a mouse and a keyboard. The Windows shortcut **Play Starfall.cmd** opens the same cloud game. You can bookmark this address. The cloud game runs while your PC is off. Friends can start their own matches at any time. Anyone with the link can create a pilot.

## Play with friends

1. Open the game in Chrome or Edge. Enter a game name and a unique username. Names can repeat. Usernames are case-insensitive and accept 3–18 letters A–Z, digits and underscores. Use separate browser profiles or devices for each person.
2. Each friend can play independently using the same game link. To join a team together, use **Invite friends → Copy party invite**. Alternatively, share the six-character code with friends and have them choose **Join party**. A party holds five. Party codes are temporary, so save the main game link for next time.
3. The party leader chooses the mode, plus the scoring preset for Ranked or Unranked. **Find match** queues the party. The server randomly assigns one of six arenas when a match forms. Open seats fill with bots after six seconds. **Start now** fills open seats immediately.
4. Choose a pilot and **Lock in**. A team may select each pilot only once. After 35 seconds the game assigns remaining pilots. Select **Click to deploy**.
5. Press **B** to choose a primary, sidearm and knife during preparation. The first round gives 18 seconds, later rounds give 12. The server locks your choices when play begins. You can still switch between carried items with **1 / 2 / 3** or the wheel. Training always allows equipment changes.

The hosting service stores pilot profiles, ratings and equipment. Use the same browser profile to reconnect. Click your name and **Save pilot file** to move to another browser. Protect this file like a password. To sign in on a different device choose **Returning pilot? Load pilot file**. Earlier local accounts and ratings remain on the original local server. Cloud pilots are separate.

## Luna Range

Choose **Training**, lock in and select **Aim drills**. During free practice, press **T** to open the same panel. Choose Rookie, Pilot or Ace and a 30 or 60 second timer.

| Exercise | How to score |
| --- | --- |
| Burst grid | Hit the three targets in any order. Each moves on impact. |
| Reaction | Hit a light before it disappears. A faster response earns more points. |
| Tracking | Keep the crosshair on the moving light. Score comes from time on target. |
| Pinpoint | Hit small targets for 160 points. A miss costs 45 points. |
| Free practice | Train in the same arena as your party, use five moving astronauts, try equipment and complete the jetpack course. |

Timed exercises use an individual lane with unlimited ammunition. Your personal bests for each combination stay in this browser. Press **Esc** to pause a timed exercise. Ordinary multiplayer matches continue while menus are open.

## Optional local server

**Play Local.cmd** runs the separate Windows server for solo or LAN play with Node.js 20 or newer. Keep its window open, and use [localhost](http://localhost:3180) or the LAN address it prints. Ctrl+C stops this server. The older **Online invite** option in this local version uses [Pinggy](https://pinggy.io/help/) for a temporary private link lasting up to 60 minutes. It depends on your computer, can expose its IP and uses a third-party relay. For everyday online play, use the bookmarked cloud game instead.

## Modes and scoring

| Mode | Rules |
| --- | --- |
| Unranked | 5v5. Attackers plant a fictional nuke at the marked site. Defenders protect it or defuse the planted objective. Teams switch sides after 14 rounds. |
| Ranked | Same objectives. Starts at 1,000 rating points. Wins add 20, losses and early exits subtract 20 down to a minimum of zero. A draw leaves rating unchanged. The matchmaker compares party averages within 250 points. Bots can fill rated games. |
| Team Deathmatch | Two teams race to 60 eliminations. Highest score after eight minutes also wins. |
| Deathmatch | Free for all. First to 30 eliminations or the leader at eight minutes wins. A tied top score is a draw. |
| Training | Luna Range has free practice with five moving targets, hit and accuracy counters, instant loadout changes and replenishing grenades. Four timed exercises are also available. |

Ranked, Unranked, TDM, and DM share six arenas. **Permafrost** on Europa is 92 m across, **Sunforge** on Io is 100 m across, and the Andromeda relay **Veil** is 86 m across. **Breakwater** on Triton spans 102 m, **Caldera** on Mars spans 108 m and **Umbra** on Titan spans 96 m. The 72 m **Luna Range** adds a stepped jetpack course.

Two scoring presets resolve the conflict between winning at 14 and reaching 14–14. Click **Win condition** in the lobby to switch.

- **First to 15** is the default. Regulation lasts up to 28 rounds. At 14–14, teams alternate roles every round until one team wins two consecutive overtime rounds. Each split pair opens a 12-second draw vote. A draw requires every human player to agree. A split vote or timeout keeps the match going. Consecutive wins count across votes.
- **First to 14** ends immediately on the fourteenth win. Regulation can last up to 27 rounds. A 14–14 tie is impossible under this preset.

A tactical round lasts 95 seconds. Hold the interaction key inside the marked zone while grounded. Planting takes 2.5 seconds and starts a 35-second countdown. Defusing takes four seconds. Once per round, the heal injection restores up to 50 health. Respawn modes refresh the kit each life.

## Default controls

| Input | In-game action |
| --- | --- |
| W A S D, mouse | Walk and look |
| Left Shift, C | Hold to run or sneak |
| Space | Jump and hold for jetpack thrust. Release and land to recharge. |
| Q | Dash, three-second cooldown |
| Left / right mouse | Fire / aim |
| 1, 2, 3 or wheel | Primary, sidearm, knife |
| R | Reload |
| G, F, H | Grenade, flash, heal |
| E | Hold to plant or defuse |
| B | Choose equipment during preparation or training. |
| T | Aim drills during training |
| Tab | Hold for scores |
| Left mouse while spectating | Switch to another living teammate |
| Esc | Release the mouse and open the match menu. Live games continue. |

Open **Settings** to edit controls, aim speed, audio levels, crosshair, field of view, shadows, frame-rate display, reduced flash brightness, and movement bob. Low render quality with shadows off helps on slower computers.

## Pilots and audio

Seven fictional pilots draw on spaceflight professions, including two Indian crew members. Arjun and Tara speak Hindi, Rei speaks Japanese, Nova speaks English, Caio speaks Brazilian Portuguese, Luc speaks French, and Vera speaks Russian. Their unique lines appear with English translations. Spoken playback uses available browser voices and can depend on the device or its speech service. Weapon sounds and footsteps mix edited CC0 recordings with synthesized effects. See [audio credits](licenses/sound.md). Menu music is synthesized in the browser.

## Cloud performance and local data

The hosted game is a small-group prototype. A Worker simulates shared matches and stores state in D1. Each client exchanges batches of commands and snapshots over HTTPS. The server stays available independently of any PC, subject to hosting availability and quotas. Latency varies, especially for distant players. No competitive anti-cheat service is included. Turn on **Settings → Graphics → Show FPS & ping** to view performance. The server grants approximately 30 seconds to reconnect before reclaiming a cloud seat.

The optional local host saves profiles, ratings, loadouts, and hashed session keys in `data/accounts.json`. Usernames and ratings belong to this server. To upgrade, stop your old host and copy its `data` folder into the new Starfall folder before launching. Keep the same localhost address and browser profile for the host.

The browser stores a private session key and settings for each address. Click your name in the lobby to save a pilot file before clearing site data or changing addresses. There is no email recovery. Load a pilot file only with the same trusted host. Local network play uses HTTP and WebSockets. The host simulates movement, collisions, score and combat. Real-time 3D models and cinematic menu artwork are separate.

## Source and tests

From this folder, run `node server.mjs` to start without opening a browser. Use `node --test` to run the simulation and multiplayer tests. Set the environment variable `PORT` to change the port or `STARFALL_DATA` to use a different profile folder. Use one server process per profile folder. If restoring dependencies from source, run `npm ci`.

| Files | Purpose |
| --- | --- |
| server.mjs, host.mjs, online.mjs, relay.pub | Web host, accounts, matchmaking, invitations and relay host key |
| match.mjs, combat.mjs, pilots.mjs, navigation.mjs | Rules, game actions, bot decisions and navigation |
| shared.js | Maps, roster, loadout and movement |
| cloud/service.mjs, cloud/league.mjs, cloud/drizzle/ | Hosted Worker logic, state transitions and SQL schema |
| public/cloud.js, public/range.js, public/field.js | Online transport, aim drills, impact effects and atmosphere |
| public/main.js, ui.js, game.js, audio.js | Screens, settings, controls, HUD and sound |
| public/world.js, station.js, cosmos.js, ridgeline.js, surfaces.js, models.js | Three.js scenes, material textures, terrain, animated pilots and props |
| test/ | Server integration and simulation tests |
| licenses/ | Font and icon licenses and original image prompts |

The included runtime uses Three.js and ws with the licenses in their respective dependency folders. The game includes Barlow Condensed, Space Grotesk, IBM Plex Mono, and Lucide icons.
