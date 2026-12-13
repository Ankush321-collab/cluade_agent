<div align="center">

# PakkaPlan

**Conditional group planning where people answer *"yes, if…"* — built to run on Claude via MCP, with zero AI inside the app.**

[Live App](https://cluade-agent.vercel.app/) · [Connect Claude MCP](#connect-to-claude-mcp) · [Run Locally](#run-locally) · [Screenshots](#screenshots)

</div>

---

## Why PakkaPlan?

Group plans fail in chat because people say **"yes, if…"** (*if Arjun comes, if it's under ₹2,000 per head, if at least 3 people join*). When one person drops out, the split cost jumps and triggers a chain reaction.

- **No in-app AI or AI keys**: Your own Claude plan handles conversation and rough notes over Streamable HTTP MCP (`/api/mcp/<token>`).
- **Deterministic fixed-point solver**: Plain TypeScript computes `ceil(sharedCost / groupSize) + fixedCost` in whole minor units and finds the largest group whose conditions all hold.
- **Private member links**: Organisers and Claude see everyone's limits; guests (`/p/<token>`) see only names and `IN` / `OUT` status.

---

## Connect to Claude (MCP)

1. Open **[https://cluade-agent.vercel.app/](https://cluade-agent.vercel.app/)** and create a workspace.
2. Copy your **Claude MCP Connector URL** (`https://cluade-agent.vercel.app/api/mcp/<token>`).
3. In **Claude** (`Customize → Connectors → + Add → Add custom connector`), paste the URL and save.
4. Ask Claude:
   > *"List my plans in PakkaPlan and show the status of my latest plan."*

<details>
<summary>Using Claude Desktop (or testing locally on localhost:3000)?</summary>

Add to `%APPDATA%\Claude\claude_desktop_config.json` (Windows) or `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS):

```json
{
  "mcpServers": {
    "pakkaplan": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "http://localhost:3000/api/mcp/<token>"]
    }
  }
}
```

**Verify MCP directly via `curl` or MCP Inspector:**

```bash
curl -s -X POST https://cluade-agent.vercel.app/api/mcp/<token> \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
```

Or run `npx @modelcontextprotocol/inspector` (Streamable HTTP transport).

</details>

---

## Screenshots

### 1. Create a Workspace → Get Dashboard & MCP URLs
![Create workspace and copy dashboard and MCP URLs](docs/screenshots/01-workspace-signup.png)

### 2. Claude Reads & Manages Your Plan via MCP
![Claude querying PakkaPlan via MCP connector](docs/screenshots/07-claude-mcp-list.jpg)

### 3. Publish Personal Member Links & Collect *"Yes"* / *"Yes, if…"* Replies
| Organiser publishes private links | Member answers *"Yes"* (`IN`) | Member sets *"Yes, if…"* (`OUT` with reason) |
| :---: | :---: | :---: |
| ![Organiser published links](docs/screenshots/03-organiser-published-links.png) | ![Member clicks Yes](docs/screenshots/04-member-yes-in.png) | ![Member sets yes_if conditions](docs/screenshots/05-member-yes-if-out.png) |

### 4. Claude Sees Live Member Updates & Fixes the Split
| Claude detects member reply live | Dashboard updates to `4 / 4` `IN` after MCP fix |
| :---: | :---: |
| ![Claude sees live member update via get_plan_status](docs/screenshots/08-claude-mcp-live-check.jpg) | ![Dashboard live update after MCP fix](docs/screenshots/06-dashboard-after-mcp-fix.png) |

---

## Run Locally

### Prerequisites
- **Node.js 20+** and **PostgreSQL** (local Postgres or two Neon branches)

```bash
git clone https://github.com/Ankush321-collab/cluade_agent.git
cd cluade_agent
npm install
cp .env.example .env
```

Fill in `.env` (startup fails immediately if any setting is missing):
- `DATABASE_URL` — primary Postgres / Neon URL
- `TEST_DATABASE_URL` — separate Postgres / Neon branch for tests (must differ from `DATABASE_URL`)
- `APP_BASE_URL` — `http://localhost:3000` locally or your Vercel URL in production
- `TOKEN_BYTES`, `POLL_INTERVAL_MS`, `MAX_PEOPLE_PER_PLAN`, `MAX_TEXT_LENGTH`, `RATE_LIMIT_PER_MINUTE`

Apply migrations & start:

```bash
npx prisma migrate deploy
npm run dev
```

Verify everything passes (lint, typecheck, Next.js build, and all 45 unit / `fast-check` / MCP / Playwright tests):

```bash
npm run gate:6
```

---

## MCP Tools

| Tool | Purpose |
| --- | --- |
| `create_plan` | Create a plan (UTC timestamps, timezone, ISO currency, minor-unit costs, guests) |
| `list_plans` | List all plans in the workspace |
| `get_plan_status` | Return `in`/`out` members, failed conditions, cost per head, and `version` |
| `simulate_change` | Test cost or guest changes in memory **without** saving to Postgres |
| `update_plan` | Atomically save changes if `expectedVersion` matches (rejects stale writes) |
| `publish_plan` | Publish the plan and generate one unique `/p/<token>` link per person |

---

> **Auth note**: The secret token in `/api/mcp/<token>` and `/dashboard?token=<token>` is a demo shortcut for this first version; production deployments would authenticate organisers via OAuth.
