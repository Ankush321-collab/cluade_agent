import { Suspense } from "react";
import { connection } from "next/server";
import { AppHeader } from "@/components/AppHeader";
import { getEnv } from "@/config/env";
import { WorkspaceSignupClient } from "@/app/WorkspaceSignupClient";

async function SignupLoader() {
  await connection();
  const { MAX_TEXT_LENGTH } = getEnv();
  return <WorkspaceSignupClient maxTextLength={MAX_TEXT_LENGTH} />;
}

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#f7f6f2] text-[#14171a]">
      <AppHeader badge="No in-app AI · MCP Ready" />

      <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-10 sm:px-6 sm:py-14">
        <header className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0f5132]">
            Conditional Group Planning
          </p>
          <h1 className="font-[family-name:var(--font-instrument-serif)] text-4xl leading-[1.1] tracking-tight text-[#14171a] sm:text-5xl">
            Plans where people answer{" "}
            <span className="italic text-[#0f5132]">&ldquo;yes, if…&rdquo;</span>
          </h1>
          <p className="max-w-2xl text-[15px] leading-relaxed text-[#535b62]">
            Claude drafts and adjusts plans through MCP, while deterministic code
            solves who is in—respecting budgets, headcount minimums, and
            required friends without guessing.
          </p>
        </header>

        <Suspense
          fallback={
            <div className="h-44 animate-pulse rounded-xl border border-[#e5e3dc] bg-white" />
          }
        >
          <SignupLoader />
        </Suspense>

        <section
          aria-label="How PakkaPlan works"
          className="grid grid-cols-1 gap-3 sm:grid-cols-3"
        >
          <div className="rounded-xl border border-[#e5e3dc] bg-white p-4">
            <p className="font-mono text-[11px] font-semibold text-[#0f5132]">
              01 · CLAUDE + MCP
            </p>
            <h2 className="mt-1 text-sm font-semibold text-[#14171a]">
              Create from rough notes
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#535b62]">
              Connect your workspace URL in Claude to turn messy chat notes into
              a structured plan.
            </p>
          </div>
          <div className="rounded-xl border border-[#e5e3dc] bg-white p-4">
            <p className="font-mono text-[11px] font-semibold text-[#0f5132]">
              02 · PRIVATE LINKS
            </p>
            <h2 className="mt-1 text-sm font-semibold text-[#14171a]">
              Share personal invites
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#535b62]">
              Each guest sets their own limits privately; peers see names and
              In/Out status only.
            </p>
          </div>
          <div className="rounded-xl border border-[#e5e3dc] bg-white p-4">
            <p className="font-mono text-[11px] font-semibold text-[#0f5132]">
              03 · EXACT SOLVER
            </p>
            <h2 className="mt-1 text-sm font-semibold text-[#14171a]">
              Simulate &amp; lock the group
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#535b62]">
              Fixed-point math finds the largest stable group, and Claude
              simulates fixes safely.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
