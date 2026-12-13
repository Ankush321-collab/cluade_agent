"use client";

import { useState, type FormEvent } from "react";
import { CopyField } from "@/components/CopyField";

interface CreatedWorkspaceResponse {
  workspace: {
    id: string;
    name: string;
  };
  dashboardUrl: string;
  mcpUrl: string;
}

export function WorkspaceSignupClient({
  maxTextLength,
}: {
  maxTextLength: number;
}) {
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedWorkspaceResponse | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const response = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = (await response.json()) as CreatedWorkspaceResponse & {
        error?: string;
      };
      if (!response.ok) {
        setError(data.error ?? "Could not create workspace");
        return;
      }
      setCreated(data);
      setName("");
    } catch {
      setError("Network error while creating workspace");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="w-full space-y-5">
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-xl border border-[#e5e3dc] bg-white p-5 shadow-[0_1px_3px_rgba(20,23,26,0.05)] sm:p-6"
      >
        <div>
          <label
            htmlFor="workspace-name"
            className="mb-1.5 block text-sm font-semibold text-[#14171a]"
          >
            Create a workspace
          </label>
          <p className="mb-3 text-xs text-[#535b62]">
            Generates a private organiser dashboard and a Claude MCP endpoint
            for your group.
          </p>
          <input
            id="workspace-name"
            name="name"
            type="text"
            required
            maxLength={maxTextLength}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Goa Weekend Crew or Thursday Turf"
            className="w-full rounded-lg border border-[#d6d3ca] bg-white px-3.5 py-2.5 text-sm text-[#14171a] placeholder:text-[#8b939b] focus:border-[#0f5132] focus:ring-2 focus:ring-[#0f5132]/15 focus:outline-none"
          />
        </div>

        {error ? (
          <p
            role="alert"
            className="rounded-lg border border-[#fecdd3] bg-[#fff1f2] px-3 py-2 text-sm text-[#9f1239]"
          >
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-[#0f5132] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#0b3d26] disabled:opacity-50"
        >
          {submitting ? "Creating workspace..." : "Create workspace"}
        </button>
      </form>

      {created ? (
        <section
          data-testid="workspace-created"
          className="space-y-4 rounded-xl border border-[#bfe0cc] bg-white p-5 shadow-[0_2px_8px_rgba(15,81,50,0.06)] sm:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#e5e3dc] pb-3">
            <div>
              <span className="inline-flex items-center rounded-full border border-[#bfe0cc] bg-[#eaf4ee] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#0f5132]">
                Shown once
              </span>
              <h2 className="mt-2 text-lg font-semibold text-[#14171a]">
                Workspace ready: {created.workspace.name}
              </h2>
              <p className="mt-0.5 text-xs text-[#535b62]">
                Copy both links now — PakkaPlan stores only a SHA-256 hash and
                cannot show this token again.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <CopyField
              label="Organiser Dashboard URL"
              value={created.dashboardUrl}
              testId="dashboard-url"
            />
            <CopyField
              label="Claude MCP Connector URL"
              value={created.mcpUrl}
              testId="mcp-url"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <a
              href={created.dashboardUrl}
              data-testid="open-dashboard-link"
              className="inline-flex items-center justify-center rounded-lg bg-[#14171a] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#2a2f35]"
            >
              Open Dashboard &rarr;
            </a>
            <p className="text-[11px] text-[#767e86]">
              Demo auth note: the URL token is a demo shortcut; production
              accounts would use OAuth.
            </p>
          </div>
        </section>
      ) : null}
    </div>
  );
}
