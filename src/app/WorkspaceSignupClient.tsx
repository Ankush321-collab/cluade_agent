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
    <div className="w-full space-y-6">
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-950"
      >
        <div>
          <label
            htmlFor="workspace-name"
            className="mb-1.5 block text-sm font-medium text-zinc-900 dark:text-zinc-100"
          >
            Create a workspace
          </label>
          <input
            id="workspace-name"
            name="name"
            type="text"
            required
            maxLength={maxTextLength}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your group or organiser name"
            className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          />
        </div>

        {error ? (
          <p
            role="alert"
            className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
          >
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          {submitting ? "Creating workspace..." : "Create workspace"}
        </button>
      </form>

      {created ? (
        <section
          data-testid="workspace-created"
          className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/50 p-5 dark:border-emerald-900 dark:bg-emerald-950/20"
        >
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              Workspace ready: {created.workspace.name}
            </h2>
            <p className="text-sm text-zinc-700 dark:text-zinc-300">
              Save both links now — this token is shown only once and is not
              recoverable later.
            </p>
          </div>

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

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <a
              href={created.dashboardUrl}
              data-testid="open-dashboard-link"
              className="inline-flex items-center justify-center rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              Open Dashboard
            </a>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Demo auth note: the secret token in the MCP URL is a demo
              shortcut; production accounts would use OAuth.
            </p>
          </div>
        </section>
      ) : null}
    </div>
  );
}
