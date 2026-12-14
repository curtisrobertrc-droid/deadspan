# Deadspan: hold the bridge

A free, fast zombie bridge-runner for **Telegram Mini Apps** that also runs in any mobile browser.
Drag to steer your squad, which fires automatically. Pick the better gate (+N, ×2, −N, ÷2), shoot gates to raise their numbers, smash crates for weapons (SMG, shotgun, railgun), set off barrels, and survive scaling hordes. There's a boss on every 5th level.

**Play:** https://curtisrobertrc-droid.github.io/deadspan/

Part of **Deadspan Arcade**, a separate brand for a small family of simple, addictive Telegram games.

## v0.3.0
- Full 3D chase camera (three.js): you run down the bridge from behind the squad. Low-poly people, gates, wrecks and a suspension bridge are built in code.
- Quality tiers, auto low / medium / high, so a mid-range phone can stay near 60 fps. Bloom, colour grade and vignette on medium and high.
- Living span: animated water, sky, fog, a window-lit skyline, fires and drifting ash or rain. Four biomes as the levels climb.
- Crowd: run cycles, the squad tightens when you turn, glowing gates, wrecks and spike strips, hit and death motion, muzzle flash and impact sparks.
- Feel: screen shake, impact frames, slow motion on a big gate and on the boss, a camera intro, and horde callouts.
- Music follows the fight (drone, pulse, drums, arp) and the bridge has wind, water and fire underneath. Still all synthesised.

The GitHub Pages build is this folder. `node scripts/pack-itch.mjs` writes `dist/deadspan-itch.zip` for itch.io. That zip stays ad-free. `python3 tools/build_y8.py` writes `dist/deadspan-y8.zip` for a later Y8 submission. The Y8 app id and game id are still blank; where to paste them is in [docs/Y8.md](docs/Y8.md).

## Features (v0.1.0)
- The simulation is still plain JavaScript with no gameplay framework. Art in the 3D view is procedural. Sound is synthesised (Web Audio). three.js, Russo One and Outfit are the only vendored third-party pieces, all MIT or SIL OFL, with no trackers.
- Juicy feedback: screen shake, number pops, particles, hit flashes, Telegram haptics, and quick retry.
- Progression: level saved to localStorage and mirrored to **Telegram CloudStorage** inside Telegram.
- Soft currency (coins) and an upgrade shop (fire rate, damage, starting squad).
- 7-day daily-reward streak.
- Monetisation hooks, **disabled until configured** in `js/config.js`:
  - Rewarded ads via **AdsGram** (double coins, revive once per run, double daily reward). Set `ADSGRAM_BLOCK_ID`.
  - **Telegram Stars** fixed-content coin packs (no random rewards). Set `BACKEND_URL` once `backend/worker.js` is deployed.
- Referral: invite button builds a `t.me/<bot>?startapp=ref_<id>` link, and new players arriving through one get a coin bonus.
- Dev flags: `?devads=1` simulates rewarded ads in a browser; `?bot=1` autoplays (for screenshots and X/TikTok clips).

More from Deadspan Arcade: [Deadspan: Outpost](https://curtisrobertrc-droid.github.io/deadspan-outpost/), a merge tower defence.

## v0.2.0
- **Endless mode** (∞ on the menu): waves never stop, difficulty climbs 0.6 levels per wave, squad capped at 150, run ends on death.
  Separate best (waves + distance), separate leaderboard (`mode: 'endless'` on the Worker's /score and /lb, no weekly prizes).
  Coins are halved per kill, +3 per wave, capped per run (80 + 22 × campaign level) and at 3 runs' worth per day.
- **Final-wave sprint**: no gates or pickups after a level's last wave; once it's down the squad auto-runs to the line at up to 2.8× speed with no damage.
- **Crisp text** on 3× phones: lighter text shadows, no group-opacity dimming on pass rows, no looping filter animation in panels, canvas up to DPR 3 (drops to 2 if the phone can't hold 40 fps).

## Layout
```
index.html, style.css      game shell + UI
js/game.js                 engine: level gen, combat, perspective sprite renderer
js/assets.js               sprite loader (WebP, pre-scaled mips, hit-flash silhouettes, fallback)
assets/img/                v2 art (AI-generated, original; ~230 KB total)
js/main.js                 UI, save, shop, daily, results
js/platform.js             Telegram WebApp SDK wrapper + storage + haptics
js/ads.js                  AdsGram rewarded ads (off until blockId set)
js/payments.js             Telegram Stars client (off until backend set)
js/audio.js                Web Audio synth SFX
backend/                   Cloudflare Worker: bot webhook, Stars invoices (not deployed yet)
docs/AUTOMATION-PLAN.md    how the business runs with minimal owner time
privacy.html, credits.html
```

## Compliance notes (UK)
- No crypto token and no token promotion in this game.
- No paid random rewards (no loot boxes) and no paid-entry prize contests.
- Stars products are fixed amounts of soft currency, which can't be withdrawn or traded.

## Run locally
`python3 -m http.server 8000` then open http://localhost:8000/
