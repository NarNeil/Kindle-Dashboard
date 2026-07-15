# Kindle Daily Ops Dashboard

A jailbroken Kindle turned into an always-on, e-ink **daily operations dashboard** —
calories, calendar, reminders, weather and a meal planner — fed automatically from
an iPhone (Apple Health, Apple Calendar, Apple Reminders) through a small
self-hosted backend.

> Heavily inspired by and built on top of
> [**thecodedose/kdashboard**](https://github.com/thecodedose/kdashboard).
> This fork rebuilds the layout, adds Calories In/Out/Net with macros, a live
> weather tile, a calendar agenda, and an iPhone-native sync path (Apple
> Shortcuts) in place of chat-based input.

<!-- Replace with a photo of your finished dashboard: -->
<img width="1576" height="2100" alt="IMG_8995" src="https://github.com/user-attachments/assets/8fd43237-e64a-4e64-bc40-82d9c78eb867" />


---

## What it does

Home screen (monochrome, e-ink friendly):

```
┌────────────────┬────────────────┬────────────────┐
│  PHOTO         │  CALORIES IN   │  CALORIES OUT  │
│                │  + P/C/F macros│  (tap → break- │
│                │                │   down page)   │
├─────────────────────────┬────────────────────────┤
│  TODAY'S CALENDAR       │  MEAL PLANNER          │
├─────────────────────────┼────────────────────────┤
│  WEATHER (icon+temp)    │  TO-DO (chores+grocery)│
└─────────────────────────┴────────────────────────┘
```

- **Calories In / Out / Net** — Calories In from dietary energy, Calories Out
  derived from Active + Resting energy, Net computed server-side. Tap **Calories
  Out** for a breakdown page (active/resting rings, net deficit/surplus, steps).
- **Calendar** — today's agenda with correct local times; tap for a full-day view.
- **Weather** — current conditions with a hand-drawn e-ink icon (sun / moon /
  cloud / rain / snow / storm / fog), temperature and feels-like. Fetched
  server-side from [Open-Meteo](https://open-meteo.com) (free, no API key).
- **To-Do** — a single merged list; tap to open and check items off.
- **Meal planner** and recipes.
- Timezone-correct dates with daylight-saving handling.
- Refreshes only when content actually changes, so the screen stays still for
  long stretches (no needless e-ink flashing).

## How it works

```
 iPhone                         Backend (InsForge)                 Kindle (KUAL)
 ─────────                      ──────────────────                 ─────────────
 Apple Health   ┐               Postgres + edge functions          native C++ renderer
 Apple Calendar ├─ Shortcut ──► iphone-sync  ──►  DB  ──► dashboard-data ──► framebuffer
 Apple Reminders┘  (HTTPS,                                (JSON)             (e-ink)
                    token hdr)   weather (Open-Meteo, cached)
```

- **Backend:** [InsForge](https://insforge.dev) (hosted Postgres + Deno edge
  functions). See `functions/` and `migrations/`.
- **iPhone:** one Apple Shortcut posts Health + Calendar + Reminders to an
  authenticated endpoint. Full build guide:
  [`docs/APPLE_SHORTCUT_SETUP.md`](docs/APPLE_SHORTCUT_SETUP.md).
- **Kindle:** a single static C++ binary (`kindle/native/`) draws straight to
  the framebuffer, launched from a KUAL extension (`kindle/kual/`).

## Setup

### 1. Backend

1. Create an [InsForge](https://insforge.dev) project and link the CLI
   (`npx @insforge/cli link`).
2. Apply the schema in `migrations/` (tables for health, calendar, reminders,
   weather, recipes). Additive, idempotent SQL — apply with the CLI.
3. Deploy the edge functions:
   ```bash
   for fn in kindle-dashboard-data kindle-dashboard-events kindle-dashboard-toggle \
             health-sync iphone-sync telegram-webhook; do
     npx @insforge/cli functions deploy "$fn" --file "functions/$fn.ts"
   done
   ```
4. Set the secrets (see [`.env.example`](.env.example)) — generate long random
   values for each token:
   - `IPHONE_SYNC_TOKEN` — the only secret the iPhone holds
   - `DASHBOARD_READ_TOKEN`, `DASHBOARD_TOGGLE_TOKEN`
   - `DASHBOARD_TIMEZONE` (e.g. `Australia/Sydney`), optional `WEATHER_LAT` / `WEATHER_LON`
   - optional Telegram / OpenAI keys for the fallback input path

### 2. Kindle (jailbroken, with KUAL + MRPI)

Build the ARM binary and package the KUAL extension:

```bash
cd kindle/native
make extension-zig      # needs Zig (or set KINDLE_CXX to an ARM toolchain)
```

Copy `build/kual-package/kindle-dashboard/` to
`/mnt/us/extensions/kindle-dashboard/` on the Kindle, create your `config.sh`
from `config.sh.example` (your function URLs + read/toggle tokens), then launch
from **KUAL → Kindle Dashboard → Start Dashboard**. Replace the neutral avatar
at `assets/profile-placeholder.pgm` with your own 1000×1000 grayscale PGM.

You can preview the layout on your computer without a Kindle:

```bash
make -C kindle/native check          # renders fixtures/dashboard-data.json
npm test                             # calorie math + timezone/DST tests
```

### 3. iPhone

Build the **Update Kindle Dashboard** shortcut following
[`docs/APPLE_SHORTCUT_SETUP.md`](docs/APPLE_SHORTCUT_SETUP.md) (reminders and
calendar are sent as simple newline text, so no fragile dictionary-arrays), add
your endpoint URL + `IPHONE_SYNC_TOKEN` header, and schedule it to run a few
times a day (or trigger with Siri).

> The signed `.shortcut` file is intentionally **not** included: an Apple
> shortcut embeds whatever token you put in it, so sharing the file would leak
> your sync token and route other people's data into your backend. Build your
> own from the guide with your own token.

## 3D-printed wall mount

A parametric OpenSCAD cradle that hangs a bare Kindle on a fabric pin board with
4 push pins, fully hidden. Source, STL and print/install guide in
[`case/`](case/).

## Repository layout

| Path | What |
|---|---|
| `functions/` | InsForge edge functions (dashboard data, sync, toggle, weather) |
| `migrations/` | Postgres schema |
| `kindle/native/` | C++ e-ink renderer + Makefile (local / ARM / KUAL package) |
| `kindle/kual/` | KUAL extension (launch scripts, assets, config example) |
| `docs/` | Apple Shortcut guide, install notes |
| `case/` | 3D-printed wall mount (OpenSCAD + STL) |
| `scripts/tests/` | calorie + timezone unit tests |

## Notes

- No secrets live in this repo — tokens go in InsForge and a local, gitignored
  `config.sh` / `.env`.
- Telegram remains available as a fallback input method but is not the primary
  interface.
