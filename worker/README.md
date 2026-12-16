# mochi-brain

Mochi's always-on brain: a Cloudflare Worker + one SQLite-backed Durable Object (free tier).
Live at **https://mochi-brain.coreydman15.workers.dev**.

The brain owns the **live layer**: caps, inventory, activity/mood/location, `world.crush`, `world.gaming`,
`world.plane`, `world.pet`, short memories, purchase log, chat log, action log. Everything else (diary, art,
paper, mail, goals, wishlist...) still comes from `https://reckon406.github.io/mochi/state.json`, which is
re-read on every tick and merged in.

## endpoints (CORS: https://reckon406.github.io + http://localhost:*)
- `GET /state` – full merged state (state.json + live layer) plus `brain: { activityId, actionAt, lastTick, log, purchases }`.
- `POST /chat {message}` – in-character reply `{ reply, action, mood, caps }`. May run one validated action.
- `POST /event {type, ...}` – visitor-triggered events from the 3D world, validated server-side:
  `vend {item}` (3 caps, item must be a real Cap-O-Matic trinket), `gift {kind, d}`, `fish {species, inches, bait}`,
  `disc`, `gaming {hours<=1}`, `worms {n<=3}`, `pet`.
- `POST /tick[?force=<action>]` – manual tick, needs `Authorization: Bearer $ADMIN_TOKEN`.

## cron
`*/30 * * * *`: sync state.json -> Gemini picks 1-3 actions from the menu in `src/rules.js` -> validated and applied.
If Gemini is unavailable, the tick falls back to one random allowed action.

## limits
- Gemini (`MODEL`, default `gemini-3.1-flash-lite`): hard cap `GEMINI_DAILY`=300 calls/UTC day; chat stops at
  300 - `TICK_RESERVE`(60) so the 48 daily ticks always fit.
- chat: 6/min per IP, 30/min global, 60/day per IP. events: 20/min per IP, 120/min global, 300/day per IP.
- Over a limit, Mochi answers with a cute offline line instead of erroring.

## merge rules (state.json -> live)
Three-way merge against the state.json values seen at the previous sync: if Mochi's bot changed caps or an
inventory count, the **difference** is applied to the live value (never below 0); new trinkets are appended;
a changed activity/mood/location or world.crush/gaming/plane/pet key is adopted; new short memories are added.
Anything the bot didn't change is left alone, so the live layer is never clobbered.

## deploy
```
cd worker
npx wrangler deploy
tr -d '\n' < ~/.secrets/gemini_api_key | npx wrangler secret put GEMINI_API_KEY
tr -d '\n' < ~/.secrets/mochi_admin_token | npx wrangler secret put ADMIN_TOKEN
```
No secrets live in `wrangler.toml`.

## phone pings (ntfy.sh)
Mochi can push free phone notifications to the ntfy app (no Grok Bot usage). Logic is in `src/notify.js`, called at the end of every 5-min tick (no new cron trigger needed).

- Topic: set as a secret, `npx wrangler secret put NTFY_TOPIC`. Without it, pings are off and nothing is queued.
  Optional: `NTFY_TOKEN` (only for reserved ntfy topics), `NTFY_ENABLED="0"` to turn pings off.
- Daily recap at 7:00-7:59pm MT (low priority): what he did, his mood, island weather.
- Event pings (default priority): new song in `music/mochi/manifest.json`, new mochi-beats track, new painting, big catch
  (18+ in, or bull trout 16+ in), game disc found, juniper stage up, goal finished, 50 caps, treehouse stage up,
  new Gazette issue, biscuit purring/playful (max 1 cat ping/day). Several events in one tick are batched into one push.
- Limits: max 6 pushes per MT day, of which max 4 are event pings (room kept for the recap). Quiet hours 10pm-8am MT:
  events are queued and sent after 8am (queued events expire after 20h). First run baselines current state so old history doesn't ping.
- Messages are written by Gemini in Mochi's voice (templates if Gemini is unavailable or near the daily cap), scrubbed to stay PG,
  with no links or visitor chat. Headers: Title, Tags, Priority, Click -> https://reckon406.github.io/mochi/.
- Note: skill level-ups live in each visitor's browser (localStorage) and never reach the brain, so they can't trigger pings yet.
