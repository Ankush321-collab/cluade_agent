# PakkaPlan

PakkaPlan is a conditional group planner where invited members answer **"yes, if…"**—specifying people who must also come, a maximum cost per head, and a minimum group size—and deterministic code computes the largest self-consistent group.

- **Zero in-app AI / zero AI keys**: Claude acts strictly as an external MCP client over Streamable HTTP (`/api/mcp/<token>`). All parsing and conversation happen on the user's own Claude plan; PakkaPlan handles persistence, exact math, privacy, and live web links.
- **Live deployment**: [https://cluade-agent.vercel.app/](https://cluade-agent.vercel.app/)
- **Demo auth notice**: The workspace secret token in `/api/mcp/<token>` and `/dashboard?token=<token>` is a demo shortcut for this first version; real customer deployments would authenticate via OAuth.

---

## Table of Contents

1. [How It Works](#how-it-works)
2. [Quick Start (Clone & Run Locally)](#quick-start-clone--run-locally)
3. [Connecting & Verifying MCP](#connecting--verifying-mcp)
4. [End-to-End Walkthrough (Screenshots)](#end-to-end-walkthrough-screenshots)
5. [MCP Tool Reference](#mcp-tool-reference)
6. [Architecture & Project Structure](#architecture--project-structure)
7. [Deploying to Vercel + Neon](#deploying-to-vercel--neon)

---

## How It Works

1. Start with everyone who answered **`yes`** or **`yes_if`**.
2. Compute the cost per head in whole minor units (e.g., paise or cents), rounding shared costs up evenly:
   `costPerHead = ceil(sharedCost / groupSize) + fixedCost`.
3. Remove anyone whose `yes_if` conditions fail (`missing_required`, `over_budget`, or `below_min_size`).
4. Repeat from step 2 until nobody else is removed.

Because every condition is monotone, this fixed-point loop converges to the unique largest group whose conditions all hold—supporting mutual dependencies (`A` needs `B` and `B` needs `A`) as well as cascading drop-outs when a departure raises the split cost for others.

---

## Quick Start (Clone & Run Locally)

### Prerequisites
- **Node.js 20+** (tested on Node 22)
- **PostgreSQL** (local PostgreSQL or two Neon branches: one primary DB and one separate test DB)

### 1. Clone and install dependencies

```bash
git clone https://github.com/Ankush321-collab/cluade_agent.git
cd cluade_agent
npm install
```

### 2. Configure `.env`

Copy `.env.example` to `.env` and fill in every setting. Startup stops immediately (`src/instrumentation.ts` + `src/config/env.ts`) and names any missing variable:

```bash
cp .env.example .env
```

| Variable | Description | Example |
| --- | --- | --- |
| `DATABASE_URL` | Primary PostgreSQL URL (local or Neon) | `postgresql://postgres:postgres@127.0.0.1:5432/pakkaplan` |
| `TEST_DATABASE_URL` | Separate PostgreSQL URL for tests (tests refuse to run if equal to `DATABASE_URL`) | `postgresql://postgres:postgres@127.0.0.1:5432/pakkaplan_test` |
| `APP_BASE_URL` | Public base URL used when generating dashboard, MCP, and `/p/<token>` links | `http://localhost:3000` |
| `TOKEN_BYTES` | Random byte count for generated workspace and member tokens | `32` |
| `POLL_INTERVAL_MS` | Live polling interval in milliseconds for organiser and member pages | `3000` |
| `MAX_PEOPLE_PER_PLAN` | Maximum invited people per plan | `50` |
| `MAX_TEXT_LENGTH` | Maximum character length for workspace, plan, and person names | `200` |
| `RATE_LIMIT_PER_MINUTE` | Per-IP rate limit per minute per endpoint bucket | `60` |

### 3. Apply database migrations

Apply migrations to your primary database (`DATABASE_URL`):

```bash
npx prisma migrate deploy
```

And apply migrations to your separate test database (`TEST_DATABASE_URL`) before running tests (PowerShell / Bash):

```bash
# Bash / macOS / Linux
DATABASE_URL="$TEST_DATABASE_URL" npx prisma migrate deploy
```

```powershell
# Windows PowerShell
node -e "process.loadEnvFile(); const { execSync } = require('node:child_process'); execSync('npx prisma migrate deploy', { stdio: 'inherit', env: { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL } });"
```

### 4. Start the app

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and verify health at [http://localhost:3000/api/health](http://localhost:3000/api/health) (`{"ok":true,"database":"connected"}`).

### 5. Run the full verification gates

Each gate runs `eslint`, `tsc --noEmit`, `prisma generate && next build`, and all Vitest + `fast-check` + Playwright suites from phase 0 up to N:

```bash
npm run gate:0   # env startup, DB health, Streamable HTTP smoke
npm run gate:1   # pure fixed-point solver + fast-check brute-force oracle
npm run gate:2   # Prisma schema, services, optimistic locking, UTC/timezone checks
npm run gate:3   # all 6 MCP tools & auth refusal checks
npm run gate:4   # Playwright organiser dashboard + 375px layout checks
npm run gate:5   # Playwright member links, privacy redaction, live polling
npm run gate:6   # rate limiting, XSS/SQL safety, zero AI keys check, full E2E
```

*(First-time Playwright setup on a fresh machine: `npx playwright install chromium`.)*

---

## Connecting & Verifying MCP

### Option A: Connect to Claude Web (`claude.ai`)

1. Open the app (`http://localhost:3000` or your deployed Vercel URL) and create a workspace.
2. Copy the **Claude MCP Connector URL**: `https://<your-app>/api/mcp/<your-token>`.
3. In **claude.ai**, open **Customize → Connectors** (or **Settings → Connectors** depending on your Claude UI version).
4. Click **+ Add → Add custom connector**.
5. Enter Name **`PakkaPlan`**, paste your **Claude MCP Connector URL**, and click **Add / Connect**.
6. In a new Claude chat, toggle **PakkaPlan** on in the connectors menu and ask:
   > *"List my PakkaPlan plans or create a weekend trip plan for 4 friends."*

*(Note: Free Claude accounts allow 1 custom connector at a time, and Claude Web requires a public HTTPS URL such as your Vercel deployment—for local `http://localhost:3000`, use Claude Desktop or MCP Inspector below.)*

### Option B: Connect to Claude Desktop (Works with Localhost & Deployed URLs)

Edit `%APPDATA%\Claude\claude_desktop_config.json` (Windows) or `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS):

```json
{
  "mcpServers": {
    "pakkaplan": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "http://localhost:3000/api/mcp/<your-token>"
      ]
    }
  }
}
```

Restart Claude Desktop completely, then ask Claude to list or create a plan.

### Option C: Check MCP Working Directly (No Claude Account Needed)

#### 1. Interactive check with MCP Inspector

```bash
npx @modelcontextprotocol/inspector
```

Select **Streamable HTTP**, paste `http://localhost:3000/api/mcp/<your-token>`, click **Connect**, and run `tools/list` or call `create_plan`.

#### 2. Command-line JSON-RPC check (`curl` / PowerShell)

Replace `<YOUR_TOKEN>` with the token from your workspace's MCP URL:

```bash
curl -s -X POST http://localhost:3000/api/mcp/<YOUR_TOKEN> \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
```

You should get HTTP `200` listing all 6 tools (`create_plan`, `list_plans`, `get_plan_status`, `simulate_change`, `update_plan`, `publish_plan`). Calling `/api/mcp/wrong-token` returns HTTP `401`.

---

## End-to-End Walkthrough (Screenshots)

The screenshots below were captured from a real end-to-end run against the compiled Next.js app (`create workspace` → `MCP create_plan` → `publish` → `member Yes` → `member Yes, if…` → `MCP simulate_change & update_plan`).

### Step 1: Create a Workspace & Copy Both URLs

Create a workspace on `/` with no login barrier. Both the **Organiser Dashboard URL** and **Claude MCP Connector URL** are displayed once (PakkaPlan stores only a SHA-256 hash of the token):

![Workspace signup displaying dashboard URL and MCP connector URL](docs/screenshots/01-workspace-signup.png)

### Step 2: Ask Claude to Create a Plan via MCP (`create_plan`)

After connecting the MCP URL in Claude, ask Claude to create a plan from rough notes. It immediately appears on your **Organiser Dashboard**:

![Organiser dashboard listing the Beach Villa Retreat plan created via MCP](docs/screenshots/02-dashboard-plans-list.png)

### Step 3: Open Plan Control & Publish Personal Member Links (`publish_plan`)

Open the plan to inspect everyone's conditions, edit costs or names, and click **Publish plan** to generate one unique `/p/<token>` invite link per member:

![Organiser plan control showing published personal invite links and pending status](docs/screenshots/03-organiser-published-links.png)

### Step 4: Member Opens Personal Link & Clicks **"Yes (I'm in)"**

Opening **Aarav's** `/p/<token>` link and clicking **Yes (I'm in)** → **Save response** updates Aarav's status to **`IN`** immediately (`1 / 4` confirmed):

![Participant Aarav clicking Yes and saving response, showing status IN](docs/screenshots/04-member-yes-in.png)

### Step 5: Member Clicks **"Yes, if…"** with Budget & Size Conditions

Opening **Chirag's** `/p/<token>` link, choosing **Yes, if…**, setting a max budget of `200000` paise (`₹2,000`) and minimum group size `3`, and saving marks Chirag **`OUT`** with the exact explanation (`Cost per head (275000) exceeds max budget (200000)`). Notice the privacy banner and redacted peer list—members see only names and `IN`/`OUT` statuses:

![Participant Chirag setting yes_if conditions and seeing OUT with reason and redacted peer list](docs/screenshots/05-member-yes-if-out.png)

### Step 6: Claude Simulates a Fix & Updates Live (`simulate_change` → `update_plan`)

Ask Claude how to bring everyone in. Claude calls `get_plan_status`, tests `sharedCost: 600000` with `simulate_change` (without writing to the DB), explains the new `₹2,000.00` per-head cost, and saves via `update_plan` with `expectedVersion`. Live polling updates the dashboard automatically to **`4 / 4`** **`IN`**:

![Organiser dashboard showing all 4 of 4 members IN at 2000 INR per head after MCP update](docs/screenshots/06-dashboard-after-mcp-fix.png)

---

## MCP Tool Reference

| Tool | Input Highlights | Behavior |
| --- | --- | --- |
| `create_plan` | `title`, `startsAt`, `timezone`, `currency`, `sharedCost`, `fixedCost`, `closesAt`, `people` | Validates limits/timezone/currency, saves atomically, returns plan + dashboard URL |
| `list_plans` | none | Lists all plans scoped to the token's workspace |
| `get_plan_status` | `planId` | Returns `inIds`, `outIds`, per-person conditions, failure reasons, `costPerHead`, and `version` |
| `simulate_change` | `planId`, optional `sharedCost`, `fixedCost`, `addPeople`, `removePersonIds`, `updateResponses` | Evaluates what-if scenarios in memory without modifying the database |
| `update_plan` | `planId`, `expectedVersion`, optional plan/people/response edits | Optimistic-lock atomic update; rolls back whole batch on error or stale version |
| `publish_plan` | `planId` | Marks plan published and returns one unique `/p/<token>` link per person |

---

## Architecture & Project Structure

```text
src/
  config/env.ts              Zod schema validating all 8 required env vars at startup
  instrumentation.ts         Enforces env validation during Next.js server boot
  domain/
    statuses.ts              Single source of truth for answer, result, and failure statuses
    money.ts                 Whole minor-unit math (ceil split) & Intl currency formatting
    schemas.ts               IANA timezone, ISO currency, and condition Zod schemas
    solver.ts                Pure fixed-point group solver (no side effects)
    format.ts                Timezone-aware timestamps and safe money formatting helpers
  db/
    schema.prisma            workspace, plan, person, and response models
    migrations/              Versioned PostgreSQL migrations
    client.ts                Uses PrismaNeon (WSS port 443) for *.neon.tech and PrismaPg locally
  services/
    auth.ts                  TOKEN_BYTES generation, SHA-256 hashing, workspace auth
    plans.ts                 createPlan, listPlans, getPlanStatus, simulatePlanChange, updatePlan, publishPlan
    people.ts                Person invite URL builder and solver input mapper
    responses.ts             Redacted participant view & closing-time response submission
    mcp.ts                   Streamable HTTP MCP server exposing the 6 PakkaPlan tools
    rateLimit.ts             Per-IP sliding-window RATE_LIMIT_PER_MINUTE limiter
    validation.ts            Shared limit, text length, date, and condition checks
    errors.ts & http.ts      Typed service errors and safe API error responses
  app/
    api/health/              Database + config health endpoint
    api/mcp/[token]/         Token-authenticated Streamable HTTP MCP route
    api/workspaces/          Workspace creation endpoint
    api/plans/               Organiser list/create/get/patch/publish endpoints
    api/p/[token]/           Participant view & submit endpoints
    dashboard/               Organiser dashboard & plan control pages
    p/[token]/               Participant invite & response page
tests/
  phase0 ... phase6          Cumulative gate suites (unit, fast-check, DB, live HTTP MCP, Playwright)
```

---

## Deploying to Vercel + Neon

1. Create a Neon PostgreSQL project with a primary branch (`DATABASE_URL`) and a separate test branch (`TEST_DATABASE_URL`).
2. Import this repository into Vercel and add all 8 environment variables from `.env.example` (setting `APP_BASE_URL` to your `https://<your-app>.vercel.app` domain with no trailing slash).
3. Run `npx prisma migrate deploy` against your Neon `DATABASE_URL` before first traffic (`src/db/client.ts` automatically routes `*.neon.tech` runtime traffic over Neon's port-443 WebSocket transport).
4. Verify `GET https://<your-app>.vercel.app/api/health` returns `{"ok":true,"database":"connected"}`.
