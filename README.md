# PakkaPlan

PakkaPlan is a conditional group planner where people answer **"yes, if..."** (required attendees, maximum cost per head, minimum group size) and deterministic code computes the largest group whose conditions all hold.

- **No AI or AI keys in the app**: Claude interacts externally as an MCP client over Streamable HTTP.
- **Demo auth note**: The workspace secret token in `/api/mcp/<token>` and `/dashboard?token=<token>` is a demo shortcut for this first version; real customer deployments would authenticate via OAuth.

## Required Environment Variables

Copy `.env.example` to `.env` and fill in every setting. Startup stops immediately and names any missing variable:

| Variable | Description |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string (Neon main branch or local DB) |
| `TEST_DATABASE_URL` | Separate PostgreSQL connection string for tests (must differ from `DATABASE_URL`) |
| `APP_BASE_URL` | Public base URL used when generating dashboard, MCP, and participant links |
| `TOKEN_BYTES` | Random byte count for workspace and participant tokens (e.g. `32`) |
| `POLL_INTERVAL_MS` | Client live-refresh polling interval in milliseconds (e.g. `3000`) |
| `MAX_PEOPLE_PER_PLAN` | Maximum invited participants per plan (e.g. `50`) |
| `MAX_TEXT_LENGTH` | Maximum character length for workspace, plan, and person names (e.g. `200`) |
| `RATE_LIMIT_PER_MINUTE` | Maximum requests per minute per client IP and endpoint bucket (e.g. `60`) |

## Local Setup & Gates

```bash
npm install
npx prisma migrate deploy
npm run dev
```

Apply migrations to your test database (`TEST_DATABASE_URL`) before running phase gates:

```bash
npm run gate:6
```

Available phase gate scripts: `gate:0`, `gate:1`, `gate:2`, `gate:3`, `gate:4`, `gate:5`, `gate:6`.

## Connecting a Fresh Workspace to Claude

1. Open the deployed site (`APP_BASE_URL`) in a browser and create a workspace.
2. Copy both links shown once:
   - **Organiser Dashboard URL**: `https://<your-app>/dashboard?token=<token>`
   - **Claude MCP Connector URL**: `https://<your-app>/api/mcp/<token>`
3. In Claude (`Settings -> Connectors -> Add custom connector`), paste the **Claude MCP Connector URL**.
4. Ask Claude to create a plan, inspect `get_plan_status`, run `simulate_change` for what-if adjustments, save confirmed changes with `update_plan`, and publish personal participant links with `publish_plan`.
5. Share each participant's `/p/<token>` link. Participants see names and `in`/`out` statuses only; only the organiser and Claude see individual conditions.

## Deploying to Vercel + Neon

1. Create a Neon PostgreSQL project with a `main` branch (`DATABASE_URL`) and a separate `test` branch (`TEST_DATABASE_URL`).
2. Deploy this repository to Vercel and add all 8 environment variables above in Project Settings.
3. Run `npx prisma migrate deploy` against your Neon `DATABASE_URL` before first traffic.
4. Verify `GET https://<your-app>/api/health` returns `{"ok":true,"database":"connected"}`.
