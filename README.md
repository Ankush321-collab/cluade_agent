# PakkaPlan

PakkaPlan is a conditional group planner where invited people answer **"yes, if…"**—specifying who else must come, a maximum cost per head, and a minimum group size—and deterministic code computes the largest group whose conditions all hold.

- **No AI or AI keys inside the app**: Claude interacts externally as an MCP client over Streamable HTTP; all attendance solving, money math, validation, and access checks run in plain TypeScript and PostgreSQL.
- **Demo auth notice**: The workspace secret token in `/api/mcp/<token>` and `/dashboard?token=<token>` is a demo shortcut for this first version; real customer deployments would authenticate via OAuth.

---

## How the Solver Works

1. Start with everyone who answered `yes` or `yes_if`.
2. Compute the per-head cost in whole minor units (such as paise or cents), rounding the shared cost up evenly:
   `costPerHead = ceil(sharedCost / groupSize) + fixedCost`.
3. Remove anyone whose `yes_if` conditions fail (missing required person, `costPerHead > maxCost`, or `groupSize < minSize`).
4. Repeat from step 2 until nobody else is removed.

Because every condition is monotone, this fixed-point loop converges to the unique largest self-consistent group—handling mutual dependencies (`A` requires `B` and `B` requires `A`) as well as cascading drop-outs when one departure raises the per-head cost for others.

---

## Screenshots (Live App)

### 1. Workspace Signup & Single-Display Connector URLs

Organisers create a workspace without an account wall and receive both their **Organiser Dashboard URL** and **Claude MCP Connector URL** once:

![Workspace creation showing dashboard and MCP connector URLs](docs/screenshots/01-workspace-signup.png)

### 2. Organiser Dashboard (Full Visibility & Live Recalculation)

The organiser sees everyone's conditions, exact `IN` / `OUT` status, failure explanations, per-head cost in the plan's currency, optimistic-lock version, and published personal links:

![Organiser dashboard showing Beach Villa Retreat plan, costs, conditions, and participant links](docs/screenshots/02-organiser-dashboard.png)

### 3. Participant View (Privacy-Preserving `"Yes, if…"` Form)

Each participant opens their own `/p/<token>` link. The page states clearly that participants see names and `IN` / `OUT` statuses only—nobody else's budget or dependency limits are ever sent to another participant:

![Participant view showing privacy notice, conditional response controls, and group status](docs/screenshots/03-participant-view.png)

---

## Stack & Project Structure

| Layer | Choice |
| --- | --- |
| Web & Server | Next.js 16 (App Router), React 19, TypeScript, Node 20+ |
| MCP | `mcp-handler@^2`, `@modelcontextprotocol/server@^2`, `zod@^4`, Streamable HTTP |
| Database | PostgreSQL (Neon in production + separate test branch) via Prisma 7 (`@prisma/adapter-pg`) |
| Testing | Vitest, `fast-check`, Playwright (Chromium) |

```text
src/
  config/env.ts              Validates all 8 required environment variables at startup
  instrumentation.ts         Fails server startup immediately if any env setting is missing
  domain/                    Pure solver, statuses, minor-unit money math, Zod schemas, formatting
  services/                  Workspace auth, plans, people, responses, MCP handler, rate limiter
  db/                        Prisma schema, migrations, and database client
  app/api/health/            Database & config health endpoint
  app/api/mcp/[token]/       Authenticated Streamable HTTP MCP endpoint
  app/api/workspaces/        Workspace signup API
  app/api/plans/             Plan list, create, update (optimistic lock), and publish APIs
  app/api/p/[token]/         Redacted participant view & response submission API
  app/dashboard/             Organiser dashboard & plan editor pages
  app/p/[token]/             Participant response page
tests/
  phase0 ... phase6          Phase-gated unit, property, integration, MCP, and Playwright suites
```

---

## MCP Tools

Authenticated via `/api/mcp/<token>`:

| Tool | Purpose |
| --- | --- |
| `create_plan` | Creates a plan with UTC timestamps, IANA timezone, ISO currency, minor-unit costs, and invited people |
| `list_plans` | Lists all plans belonging to the authenticated workspace |
| `get_plan_status` | Returns who is `in`, who is `out`, failed conditions, per-head cost, and current `version` |
| `simulate_change` | Tests cost, guest, or response changes in memory **without** writing to the database |
| `update_plan` | Atomically saves changes if `expectedVersion` matches the latest `version` (rejects stale writes) |
| `publish_plan` | Publishes the plan and returns one unique personal `/p/<token>` link per participant |

---

## Required Environment Variables

Copy `.env.example` to `.env` and configure all 8 variables before starting or building:

| Variable | Description |
| --- | --- |
| `DATABASE_URL` | Primary PostgreSQL URL (Neon main branch or local DB) |
| `TEST_DATABASE_URL` | Separate PostgreSQL URL for tests (tests refuse to run if equal to `DATABASE_URL`) |
| `APP_BASE_URL` | Public base URL used for generated dashboard, MCP, and participant links |
| `TOKEN_BYTES` | Random byte count for generated workspace and participant tokens (e.g. `32`) |
| `POLL_INTERVAL_MS` | Live polling interval in milliseconds for organiser and participant pages (e.g. `3000`) |
| `MAX_PEOPLE_PER_PLAN` | Maximum number of invited people allowed per plan (e.g. `50`) |
| `MAX_TEXT_LENGTH` | Maximum character length for workspace, plan, and person names (e.g. `200`) |
| `RATE_LIMIT_PER_MINUTE` | Per-IP rate limit per minute per endpoint bucket (e.g. `60`) |

---

## Local Setup & Phase Gates

```bash
npm install
npx prisma migrate deploy
npm run dev
```

Apply migrations to your test database (`TEST_DATABASE_URL`) as well, then run any cumulative verification gate (`lint`, `typecheck`, `prisma generate && next build`, and all tests from phase 0 through N):

```bash
npm run gate:0
npm run gate:1
npm run gate:2
npm run gate:3
npm run gate:4
npm run gate:5
npm run gate:6
```

---

## Connecting a Fresh Workspace to Claude

1. Open your deployed site (`APP_BASE_URL`) and create a workspace.
2. Copy both links shown once:
   - **Organiser Dashboard URL**: `https://<your-app>/dashboard?token=<token>`
   - **Claude MCP Connector URL**: `https://<your-app>/api/mcp/<token>`
3. In Claude (**Settings → Connectors → Add custom connector**), paste the **Claude MCP Connector URL**.
4. Ask Claude to create a plan from rough notes, check `get_plan_status`, explore options with `simulate_change`, save confirmed edits with `update_plan`, and publish personal participant links with `publish_plan`.
5. Share each participant's `/p/<token>` link. Updates from participants and Claude appear live on both pages without reloading.

---

## Deploying to Vercel + Neon

1. Create a Neon PostgreSQL project with a primary branch (`DATABASE_URL`) and a separate test branch (`TEST_DATABASE_URL`).
2. Deploy to Vercel and set all 8 environment variables in Project Settings (`APP_BASE_URL` set to your `https://<app>.vercel.app` URL).
3. Run `npx prisma migrate deploy` against your Neon `DATABASE_URL`.
4. Confirm `GET https://<your-app>.vercel.app/api/health` returns `{"ok":true,"database":"connected"}`.
