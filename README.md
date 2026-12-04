# Live Activity Server

A Node.js and TypeScript background orchestrator that polls live cricket scores from the **Sportmonks Cricket API v2.0**, enriches match and team metadata from **Supabase**, and pushes real-time **iOS Live Activity** updates (`start`, `update`, `end`) via **Apple Push Notification service (APNs)**.

---

## Architecture & How It Works

The service runs a continuous polling loop (`src/index.ts`) every **60 seconds** (`POLL_INTERVAL = 60000`):

```
┌──────────────────────┐       ┌─────────────────────────┐       ┌──────────────────────┐
│  Sportmonks API v2   │──────▶│   Orchestrator Loop     │──────▶│      Apple APNs      │
│   (/livescores)      │       │     (src/index.ts)      │       │  (node-apn / HTTP2)  │
└──────────────────────┘       └────────────┬────────────┘       └──────────────────────┘
                                            │
                                            ▼
                               ┌─────────────────────────┐
                               │        Supabase         │
                               │  • live_activity_tokens │
                               │  • users (is_premium)   │
                               │  • teams                │
                               └─────────────────────────┘
```

### Orchestration Flow

1. **Fetch Live Scores**: Calls `fetchLiveScores()` (`src/sportsmonk.ts`) with a 10s timeout and up to 5 retries using exponential backoff (`2s`, `4s`, `8s`, `16s`). If the API fails after all retries, the iteration is skipped without tearing down active Live Activities.
2. **Transform & Enrich**: Pre-fetches all teams from Supabase (`getAllTeams()`) and transforms each Sportmonks fixture into a `MatchUI` object (`transformSportmonkToMatchUI()`), mapping match formats (`T20`, `ODI`, `TEST`), statuses (`LIVE`, `INNINGS_BREAK`, `COMPLETED`, `ABANDONED`), innings scores, and 2nd-innings target runs.
3. **Group by League**: Groups live matches by `leagueId` (`leagueMap`) and selects the first match in each league as the `primaryMatch`. Tracks active match IDs in memory (`activeMatches`).
4. **Filter Premium Subscribers**: Queries Supabase (`getLiveActivityTokens(leagueId)`) for tokens belonging to users with `users.is_premium = true`. A token with a `null`/empty `league_id` acts as a wildcard and matches any league.
5. **Dispatch APNs Live Activity Pushes**:
   - **Active session (`activity_token` present)**:
     - If `primaryMatch` is `COMPLETED` or `ABANDONED` and no other matches in that league are `LIVE` or `INNINGS_BREAK`, sends an `end` push (`sendEndActivity`) with immediate dismissal and clears `activity_token` in Supabase.
     - If another match in the league is still live, switches to that match and sends an `update` push (`sendUpdateActivity`).
     - Otherwise, sends an `update` push for `primaryMatch`. If APNs returns `ExpiredToken`, `Unregistered`, `BadDeviceToken`, or `DeviceTokenNotForTopic`, the server clears `activity_token` and attempts recovery via `sendStartActivity` if a `push_to_start_token` is available.
   - **New session (`push_to_start_token` present, no `activity_token`)**:
     - Sends a `start` push (`sendStartActivity`) with `MatchLiveActivityAttributes` to wake the iOS app and start the Live Activity.
     - Rate-limited per `userId:leagueId` with a **10-minute cooldown** (`START_PUSH_COOLDOWN`) to prevent duplicate start pushes.
6. **Cleanup Disappeared Matches**: If a previously active match disappears from the Sportmonks `/livescores` feed and its league has no remaining live matches, sends `sendEndActivity` (with `status: 'COMPLETED'`) to all users holding an `activity_token` for that league and clears their tokens.

---

## Project Structure

```text
live-activity-server/
├── src/
│   ├── index.ts              # Main 60s orchestration loop & lifecycle management
│   ├── sportsmonk.ts         # Sportmonks Cricket API client & MatchUI transformer
│   ├── supabase.ts           # Supabase client & queries (tokens, teams)
│   ├── apns.ts               # APNs provider & start/update/end Live Activity senders
│   └── types.ts              # TypeScript interfaces (MatchUI, LiveActivityToken, TeamDB)
├── test-connectivity.ts      # Connectivity check for Supabase & Sportmonks API
├── test-apns.ts              # CLI diagnostic to send a test Live Activity start push
├── test-update-apns.ts       # CLI diagnostic to send a test Live Activity update push
├── debug-apn-compile.ts      # Inspects compiled node-apn payload & headers
├── list-tokens.ts            # Lists token summaries from live_activity_tokens
├── fetch-all-tokens.ts       # Dumps full JSON of all live_activity_tokens rows
├── force-update-token.ts     # Upserts a push_to_start_token for a user in Supabase
├── inspect-mapping.ts        # Inspects sample rows from the live_matches table
├── check-matches-table.ts    # Checks whether the matches table exists in Supabase
├── package.json
└── tsconfig.json
```

---

## Prerequisites

- **Node.js** (v18+ recommended, ESM with `ts-node` / TypeScript 5.x)
- **Sportmonks Cricket API v2.0** token
- **Supabase** project with the required tables
- **Apple Developer** account with an APNs `.p8` key and **Live Activities** + **Push-to-Start** enabled for your App ID

---

## Environment Variables

Create a `.env` file in the project root (ignored by `.gitignore`):

```env
# Sportmonks API
SPORTSMONK_API_TOKEN=your_sportmonks_api_token

# Supabase
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your_supabase_anon_key

# Apple Push Notification service (APNs)
APNS_KEY_PATH=./AuthKey_XXXXXXXXXX.p8
APNS_KEY_ID=XXXXXXXXXX
APPLE_TEAM_ID=XXXXXXXXXX
APPLE_BUNDLE_ID=com.example.yourapp
APNS_PRODUCTION=false

# Optional: override the push-to-start topic (defaults to <APPLE_BUNDLE_ID>.push-type.liveactivity)
# APNS_TOPIC_OVERRIDE=com.example.yourapp.push-type.liveactivity
```

> **Note:** `.env` and `*.p8` / `*.cer` files are excluded in `.gitignore`—never commit credentials or keys.

---

## Supabase Schema Requirements

Based on the queries in `src/supabase.ts` and types in `src/types.ts`, the server expects the following tables:

1. **`users`**
   - `is_premium` (`boolean`) — joined via `users!inner(is_premium)` to restrict Live Activities to premium users.

2. **`live_activity_tokens`**
   - `user_id` (`string`, primary/unique key for upserts)
   - `push_to_start_token` (`string | null`)
   - `activity_token` (`string | null`)
   - `device_type` (`string`, e.g., `'ios'`)
   - `league_id` (`string | null` — `null` acts as a wildcard for any league)
   - `created_at` (`timestamp`)
   - `updated_at` (`timestamp`)

3. **`teams`**
   - `id` (`number` — matches Sportmonks `localteam_id` / `visitorteam_id`)
   - `name` (`string`)
   - `team_code` (`string`, e.g., `IND`, `ENG`)
   - `team_flag` (`string`, URL to team flag image)
   - Optional metadata: `team_tag`, `country`, `home_city`, `logo`, `national_team`

---

## Installation & Usage

Install dependencies:

```bash
npm install
```

### Run in Development

```bash
npm run dev
```

### Build & Run in Production

```bash
npm run build
npm start
```

### Connectivity Test

Verify Supabase tables and Sportmonks `/livescores` connectivity:

```bash
npm test
```

---

## Diagnostic & Utility Scripts

Run any root diagnostic script with `ts-node` (ESM):

- **Send a test `start` push:**
  ```bash
  npx ts-node --esm test-apns.ts <PUSH_TO_START_TOKEN> [production|sandbox] [TOPIC]
  ```
- **Send a test `update` push:**
  ```bash
  npx ts-node --esm test-update-apns.ts <ACTIVITY_TOKEN> [TOPIC]
  ```
- **Inspect compiled APNs payload & headers:**
  ```bash
  npx ts-node --esm debug-apn-compile.ts
  ```
- **List stored tokens in Supabase:**
  ```bash
  npx ts-node --esm list-tokens.ts
  # or full JSON dump:
  npx ts-node --esm fetch-all-tokens.ts
  ```
- **Manually upsert a `push_to_start_token`:**
  ```bash
  npx ts-node --esm force-update-token.ts <USER_ID> <NEW_TOKEN> [MATCH_ID]
  ```

---

## APNs Payload Contract (`MatchLiveActivityAttributes`)

The iOS app's `ActivityAttributes` struct must match the payload sent by `src/apns.ts`:

- **Topic**: `<APPLE_BUNDLE_ID>.push-type.liveactivity` (with `apns-push-type: liveactivity`)
- **Attributes (`start` event)**:
  - `attributes-type`: `"MatchLiveActivityAttributes"`
  - `attributes`: `{ matchId: number, leagueId: number, matchName: string }`
- **`content-state` (`MatchUI`)**:
  - `matchId`, `format` (`"T20" | "ODI" | "TEST"`), `status` (`"LIVE" | "INNINGS_BREAK" | "COMPLETED" | "ABANDONED"`), `currentInnings`
  - `teams`: `{ home: TeamUI, away: TeamUI }` (`id`, `name`, `code`, `flag`)
  - `scores`: `InningScoreUI[]` (`teamId`, `inning`, `runs`, `wickets`, `overs`, `completed`)
  - `target` (optional): `{ runs: number }`
  - `meta`: `{ round: string, startTime: string }`
  - `tossWonTeamId` (optional), `elected` (`"batting" | "bowling" | null`)
